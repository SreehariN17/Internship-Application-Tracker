"""Flask application and command-line setup."""

from datetime import date, datetime, timezone
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
from pathlib import Path
import sqlite3

import click
from flask import Flask, Response, jsonify, render_template, request, current_app, g
from werkzeug.exceptions import BadRequest, UnsupportedMediaType, RequestEntityTooLarge

from career_insights import calculate_insights
from database import connect_db, init_db, migrate_resources, migrate_statuses
from resource_links import RESOURCE_FIELDS, load_email_links, replace_email_links, validate_resources
from spreadsheet_io import build_preview, csv_output, duplicate_key, existing_keys, local_date


STATUSES = ("Applied", "Assessment", "Interview", "Offer", "Rejected", "Withdrawn")
LEGACY_STATUSES = {"applied": "Applied", "interviewing": "Interview", "offer": "Offer",
                   "rejected": "Rejected", "withdrawn": "Withdrawn"}
APPLICATION_SELECT = (
    "SELECT a.id, a.company_id, c.name AS company_name, a.position, "
    "a.status, a.applied_date, a.notes, a.job_posting_url, a.application_portal_url "
    "FROM applications AS a "
    "JOIN companies AS c ON c.id = a.company_id"
)


def get_database_path():
    """Hosted visitors use a request-local path; local apps keep their configured DB."""
    return getattr(g, "database_path", current_app.config["DATABASE"])


def application_json(row, email_links=None):
    result = dict(row)
    result["status"] = LEGACY_STATUSES.get(result["status"], result["status"])
    result["email_links"] = email_links if email_links is not None else []
    return result


def application_results(connection, rows):
    """Attach email links with a batch query while keeping API wrappers unchanged."""
    links = load_email_links(connection, [row["id"] for row in rows])
    return [application_json(row, links.get(row["id"], [])) for row in rows]


def validated_body(partial=False):
    """Return cleaned fields or raise ValueError with a useful client message."""
    try:
        data = request.get_json()
    except (BadRequest, UnsupportedMediaType) as error:
        raise ValueError("Send a valid JSON object with Content-Type: application/json.") from error
    return validate_application_data(data, partial)


def validate_application_data(data, partial=False):
    """Shared validation for normal API writes and normalized spreadsheet rows."""
    if not isinstance(data, dict) or not data:
        raise ValueError("Request body must be a non-empty JSON object.")
    fields = {"company_name", "position", "status", "applied_date", "notes"} | RESOURCE_FIELDS
    if data.keys() - fields:
        raise ValueError("Unknown fields: " + ", ".join(sorted(data.keys() - fields)))
    required = {"company_name", "position", "status", "applied_date"}
    if not partial and required - data.keys():
        raise ValueError("Missing required fields: " + ", ".join(sorted(required - data.keys())))
    for field in required & data.keys():
        if not isinstance(data[field], str) or not data[field].strip():
            raise ValueError(f"{field} must be a non-empty string.")
    for field in ("company_name", "position"):
        if field in data:
            data[field] = data[field].strip()
    if "status" in data and data["status"] not in STATUSES:
        raise ValueError("status must be one of: " + ", ".join(STATUSES))
    if "applied_date" in data:
        try:
            parsed = date.fromisoformat(data["applied_date"])
            if parsed.isoformat() != data["applied_date"]:
                raise ValueError
        except ValueError as error:
            raise ValueError("applied_date must be a valid date in YYYY-MM-DD format.") from error
    if "notes" in data and data["notes"] is not None and not isinstance(data["notes"], str):
        raise ValueError("notes must be a string or null.")
    validate_resources(data)
    return data



INTERVIEW_TIMEZONE = ZoneInfo("America/New_York")


def interview_datetime(value):
    """Compare every schedule as an aware datetime, including legacy values."""
    if "T" in value:
        scheduled = datetime.fromisoformat(value)
    else:
        if date.fromisoformat(value).isoformat() != value:
            raise ValueError("Use YYYY-MM-DD for date-only interviews.")
        scheduled = datetime.fromisoformat(value)
    if scheduled.tzinfo is None:
        scheduled = scheduled.replace(tzinfo=INTERVIEW_TIMEZONE)
    return scheduled.astimezone(timezone.utc)


def interview_json(row):
    result = dict(row)
    result["date_only"] = "T" not in result["interview_date"]
    result["scheduled_at"] = interview_datetime(result["interview_date"]).isoformat()
    return result


def sorted_interviews(rows):
    return sorted((interview_json(row) for row in rows),
                  key=lambda row: (datetime.fromisoformat(row["scheduled_at"]), row["id"]))


def validated_interview_body(partial=False):
    try:
        data = request.get_json()
    except (BadRequest, UnsupportedMediaType) as error:
        raise ValueError("Send a valid JSON object.") from error

    fields = {"interview_date", "type"}
    if not isinstance(data, dict) or not data or set(data) - fields or (not partial and set(data) != fields):
        raise ValueError("Provide interview_date and type only.")

    for field in fields & data.keys():
        if not isinstance(data[field], str) or not data[field].strip():
            raise ValueError(f"{field} must be a non-empty string.")

    if "interview_date" in data:
        try:
            interview_datetime(data["interview_date"])
        except (ValueError, OverflowError) as error:
            raise ValueError("interview_date must be a valid ISO 8601 date or datetime.") from error

    if "type" in data:
        data["type"] = data["type"].strip()
    return data



def company_id_for(connection, name):
    """Compare trimmed, casefolded names, including existing company records."""
    for company in connection.execute("SELECT id, name FROM companies ORDER BY id"):
        if company["name"].strip().casefold() == name.casefold():
            return company["id"]
    return connection.execute("INSERT INTO companies (name) VALUES (?)", (name,)).lastrowid


def insert_application(connection, data):
    """Caller owns the transaction, including company reuse and resource writes."""
    company_id = company_id_for(connection, data["company_name"])
    cursor = connection.execute(
        "INSERT INTO applications (company_id, position, status, applied_date, notes, "
        "job_posting_url, application_portal_url) VALUES (?, ?, ?, ?, ?, ?, ?)",
        (company_id, data["position"], data["status"], data["applied_date"], data.get("notes"),
         data.get("job_posting_url"), data.get("application_portal_url")),
    )
    replace_email_links(connection, cursor.lastrowid, data.get("email_links", []))
    return cursor.lastrowid


def spreadsheet_json(allowed_fields):
    # Allow JSON escaping overhead while enforcing the 2 MB source limit after decoding.
    if request.content_length and request.content_length > 12 * 1024 * 1024 + 8192:
        raise ValueError("Request too large. Spreadsheet input is limited to 2 MB.")
    try:
        data = request.get_json()
    except (BadRequest, UnsupportedMediaType) as error:
        raise ValueError("Send a valid JSON object with Content-Type: application/json.") from error
    if not isinstance(data, dict) or set(data) - allowed_fields:
        raise ValueError("Send a JSON object containing supported fields only.")
    return data


def spreadsheet_preview(connection, data):
    return build_preview(connection, data.get("text"), data.get("format"), data.get("mapping"),
                         data.get("local_date"), validate_application_data)


def csv_response(applications, filename):
    return Response(csv_output(applications), content_type="text/csv; charset=utf-8",
                    headers={"Content-Disposition": f'attachment; filename="{filename}"'})


def create_app(test_config=None):
    """Create an app; tests can override the database path."""
    app = Flask(__name__, instance_relative_config=True)
    app.config["MAX_CONTENT_LENGTH"] = 12 * 1024 * 1024 + 8192
    app.config["DATABASE"] = str(Path(app.instance_path) / "tracker.db")
    if test_config is not None:
        app.config.update(test_config)

    @app.before_request
    def limit_streamed_body():
        # Lengthless WSGI streams can stop at the cap without raising. Reject
        # there before accepting a valid JSON prefix followed by oversized data.
        limit = request.max_content_length
        if (request.content_length is None and limit is not None and
                request.environ.get("wsgi.input_terminated")):
            if len(request.get_data(cache=True)) >= limit:
                raise RequestEntityTooLarge()

    @app.get("/")
    def dashboard():
        """Serve the application management dashboard."""
        return render_template("index.html")

    @app.get("/health")
    def health():
        """Report that the API is running (does not check database readiness)."""
        return jsonify(status="ok"), 200

    @app.errorhandler(RequestEntityTooLarge)
    def request_too_large(error):
        return jsonify(error="Request too large. Spreadsheet source text is limited to 2 MB."), 413

    @app.errorhandler(sqlite3.Error)
    def database_error(error):
        app.logger.error("Database request failed: %s", error)
        return jsonify(error="Database operation failed."), 500

    @app.get("/applications")
    def list_applications():
        status = request.args.get("status")
        if status is not None and status not in STATUSES:
            return jsonify(error="status must be one of: " + ", ".join(STATUSES)), 400

        query = APPLICATION_SELECT
        parameters = []
        if status is not None:
            # Include old stored labels that represent the requested API status.
            parameters = [status] + [
                legacy for legacy, current in LEGACY_STATUSES.items() if current == status
            ]
            placeholders = ", ".join("?" for _ in parameters)
            query += f" WHERE a.status IN ({placeholders})"
        query += " ORDER BY a.applied_date DESC, a.id DESC"
        with connect_db(get_database_path()) as connection:
            rows = connection.execute(query, parameters).fetchall()
            applications = application_results(connection, rows)
        return jsonify(applications=applications)

    @app.get("/insights")
    def insights():
        try:
            zone = ZoneInfo(request.args.get("time_zone", "America/New_York"))
            reference = date.fromisoformat(local_date(request.args.get(
                "local_date", datetime.now(zone).date().isoformat())))
            # Eight full reporting periods need room before the reference date.
            if reference.year < 2 or reference.year >= 9999:
                raise ValueError("local_date must be between years 0002 and 9998.")
        except (ValueError, ZoneInfoNotFoundError):
            return jsonify(error="Use a valid local_date (YYYY-MM-DD) and IANA time_zone."), 400
        with connect_db(get_database_path()) as connection:
            result = calculate_insights(connection, reference, zone, STATUSES,
                                        LEGACY_STATUSES, interview_json)
        return jsonify(result)

    @app.get("/statistics")
    def statistics():
        """Return application totals, including a count for every API status."""
        with connect_db(get_database_path()) as connection:
            rows = connection.execute(
                "SELECT status, COUNT(*) AS count FROM applications GROUP BY status"
            ).fetchall()
        by_status = {status: 0 for status in STATUSES}
        total_applications = 0
        for row in rows:
            count = row["count"]
            total_applications += count
            label = LEGACY_STATUSES.get(row["status"], row["status"])
            if label in by_status:
                by_status[label] += count
        return jsonify(total_applications=total_applications, by_status=by_status)

    @app.get("/applications/<int:application_id>")
    def get_application(application_id):
        with connect_db(get_database_path()) as connection:
            row = connection.execute(APPLICATION_SELECT + " WHERE a.id = ?", (application_id,)).fetchone()
            if row is None:
                return jsonify(error="Application not found."), 404
            application = application_results(connection, [row])[0]
        return jsonify(application=application)

    @app.post("/applications")
    def create_application():
        try:
            data = validated_body()
        except ValueError as error:
            return jsonify(error=str(error)), 400
        with connect_db(get_database_path()) as connection:
            # Acquire the write lock before company lookup to prevent duplicate creation.
            connection.execute("BEGIN IMMEDIATE")
            application_id = insert_application(connection, data)
            row = connection.execute(APPLICATION_SELECT + " WHERE a.id = ?", (application_id,)).fetchone()
            application = application_results(connection, [row])[0]
        return jsonify(application=application), 201, {"Location": f"/applications/{row['id']}"}

    @app.post("/applications/import/preview")
    def preview_import():
        try:
            data = spreadsheet_json({"text", "format", "mapping", "local_date"})
            with connect_db(get_database_path()) as connection:
                preview = spreadsheet_preview(connection, data)
        except ValueError as error:
            return jsonify(error=str(error)), 400
        return jsonify(preview)

    @app.post("/applications/import")
    def import_applications():
        try:
            data = spreadsheet_json({"text", "format", "mapping", "local_date", "selected_rows", "include_duplicates"})
            selected = data.get("selected_rows")
            include_duplicates = data.get("include_duplicates", False)
            if (not isinstance(selected, list) or not selected or len(selected) > 1000 or
                    any(type(number) is not int for number in selected) or len(set(selected)) != len(selected)):
                raise ValueError("selected_rows must contain 1–1,000 distinct spreadsheet row numbers.")
            if type(include_duplicates) is not bool:
                raise ValueError("include_duplicates must be true or false.")
            with connect_db(get_database_path()) as connection:
                connection.execute("BEGIN IMMEDIATE")
                preview = spreadsheet_preview(connection, data)  # Never trust a client's old preview.
                by_number = {row["row"]: row for row in preview["rows"]}
                if any(number not in by_number or not by_number[number]["valid"] for number in selected):
                    raise ValueError("Select only valid rows from the current preview; preview again after correcting data.")
                keys = existing_keys(connection)
                imported_ids = []
                duplicate_skipped = 0
                for row in preview["rows"]:
                    if row["row"] not in selected:
                        continue
                    key = duplicate_key(row["application"])
                    if (row["duplicate"] or key in keys) and not include_duplicates:
                        duplicate_skipped += 1
                        continue
                    imported_ids.append(insert_application(connection, row["application"]))
                    keys.add(key)
        except ValueError as error:
            return jsonify(error=str(error)), 400
        return jsonify(imported=len(imported_ids), skipped=len(preview["rows"]) - len(imported_ids),
                       duplicate_skipped=duplicate_skipped, imported_ids=imported_ids), 201

    @app.post("/applications/export")
    def export_applications():
        try:
            data = spreadsheet_json({"application_ids", "local_date"})
            today = local_date(data.get("local_date"))
            ids = data.get("application_ids")
            if ids is not None and (not isinstance(ids, list) or len(ids) > 10000 or
                                    any(type(number) is not int for number in ids) or len(set(ids)) != len(ids)):
                raise ValueError("application_ids must be up to 10,000 distinct integer IDs in export order.")
            with connect_db(get_database_path()) as connection:
                rows = [application_json(row) for row in connection.execute(
                    APPLICATION_SELECT + " ORDER BY a.applied_date DESC, a.id DESC"
                ).fetchall()]
            if ids is not None:
                by_id = {row["id"]: row for row in rows}
                if any(number not in by_id for number in ids):
                    raise ValueError("An exported application no longer exists. Refresh the list and try again.")
                rows = [by_id[number] for number in ids]
        except ValueError as error:
            return jsonify(error=str(error)), 400
        return csv_response(rows, f"scarlettrack-applications-{today}.csv")

    @app.get("/applications/import/template")
    def import_template():
        try:
            today = local_date(request.args.get("local_date", date.today().isoformat()))
        except ValueError as error:
            return jsonify(error=str(error)), 400
        return csv_response([{"company_name": "Example Campus Robotics (Fictional)",
                              "position": "Example Internship", "status": "Applied", "applied_date": today,
                              "notes": "Fictional example: replace or remove before importing.",
                              "job_posting_url": "https://example.com/jobs/example",
                              "application_portal_url": "https://example.com/applications"}],
                            "scarlettrack-import-template.csv")

    @app.patch("/applications/<int:application_id>")
    def update_application(application_id):
        try:
            data = validated_body(partial=True)
        except ValueError as error:
            return jsonify(error=str(error)), 400
        with connect_db(get_database_path()) as connection:
            connection.execute("BEGIN IMMEDIATE")
            if connection.execute("SELECT id FROM applications WHERE id = ?", (application_id,)).fetchone() is None:
                return jsonify(error="Application not found."), 404
            if "company_name" in data:
                data["company_id"] = company_id_for(connection, data.pop("company_name"))
            email_links = data.pop("email_links", None)
            # Column names come only from validated fields above; all values are bound.
            if data:
                assignments = ", ".join(f"{field} = ?" for field in data)
                connection.execute(
                    f"UPDATE applications SET {assignments} WHERE id = ?",
                    (*data.values(), application_id),
                )
            if email_links is not None:
                replace_email_links(connection, application_id, email_links)
            row = connection.execute(APPLICATION_SELECT + " WHERE a.id = ?", (application_id,)).fetchone()
            application = application_results(connection, [row])[0]
        return jsonify(application=application)

    @app.delete("/applications/<int:application_id>")
    def delete_application(application_id):
        with connect_db(get_database_path()) as connection:
            connection.execute("BEGIN IMMEDIATE")
            if connection.execute("SELECT id FROM applications WHERE id = ?", (application_id,)).fetchone() is None:
                return jsonify(error="Application not found."), 404
            if connection.execute("SELECT id FROM interviews WHERE application_id = ? LIMIT 1", (application_id,)).fetchone():
                return jsonify(error="Application has related interviews and cannot be deleted."), 409
            connection.execute("DELETE FROM applications WHERE id = ?", (application_id,))
        return "", 204

    @app.cli.command("migrate-resources")
    def migrate_resources_command():
        """Add optional application resources to an existing database."""
        try:
            migrate_resources(app.config["DATABASE"])
        except (sqlite3.Error, OSError, ValueError) as error:
            raise click.ClickException(f"Resource migration failed: {error}") from error
        click.echo("Resource migration complete.")

    @app.cli.command("migrate-statuses")
    def migrate_statuses_command():
        """Expand status choices in an existing database, preserving its data."""
        try:
            migrate_statuses(app.config["DATABASE"])
        except (sqlite3.Error, OSError, ValueError) as error:
            raise click.ClickException(f"Status migration failed: {error}") from error
        click.echo("Status migration complete.")

    @app.cli.command("init-db")
    def init_db_command():
        """Create missing database tables without deleting existing data."""
        try:
            init_db(app.config["DATABASE"])
        except (sqlite3.Error, OSError) as error:
            raise click.ClickException(f"Database initialization failed: {error}") from error
        click.echo("Database initialized.")


    @app.post("/applications/<int:application_id>/interviews")
    def add_interview(application_id):
        try:
            data = validated_interview_body()
        except ValueError as error:
            return jsonify(error=str(error)), 400

        with connect_db(get_database_path()) as connection:
            connection.execute("BEGIN IMMEDIATE")

            application = connection.execute(
                "SELECT id FROM applications WHERE id = ?",
                (application_id,)
            ).fetchone()

            if application is None:
                return jsonify(error="Application not found."), 404

            cursor = connection.execute(
                "INSERT INTO interviews "
                "(application_id, interview_date, type) "
                "VALUES (?, ?, ?)",
                (application_id, data["interview_date"], data["type"])
            )

            interview = connection.execute(
                "SELECT id, application_id, interview_date, type "
                "FROM interviews WHERE id = ?",
                (cursor.lastrowid,)
            ).fetchone()

        return jsonify(interview=interview_json(interview)), 201

    
    @app.get("/applications/<int:application_id>/interviews")
    def list_interviews(application_id):
        with connect_db(get_database_path()) as connection:
            application = connection.execute(
                "SELECT id FROM applications WHERE id = ?",
                (application_id,)
            ).fetchone()

            if application is None:
                return jsonify(error="Application not found."), 404

            interviews = connection.execute(
                "SELECT id, application_id, interview_date, type "
                "FROM interviews "
                "WHERE application_id = ?",
                (application_id,)
            ).fetchall()

        return jsonify(
            interviews=sorted_interviews(interviews)
        ), 200

    @app.get("/interviews")
    def all_interviews():
        """One joined read for the global schedule, independent of list filters."""
        with connect_db(get_database_path()) as connection:
            rows = connection.execute(
                "SELECT i.id, i.application_id, i.interview_date, i.type, "
                "c.name AS company_name, a.position FROM interviews AS i "
                "JOIN applications AS a ON a.id = i.application_id "
                "JOIN companies AS c ON c.id = a.company_id"
            ).fetchall()
        return jsonify(interviews=sorted_interviews(rows))

    @app.patch("/applications/<int:application_id>/interviews/<int:interview_id>")
    def update_interview(application_id, interview_id):
        try:
            data = validated_interview_body(partial=True)
        except ValueError as error:
            return jsonify(error=str(error)), 400
        with connect_db(get_database_path()) as connection:
            connection.execute("BEGIN IMMEDIATE")
            row = connection.execute(
                "SELECT id FROM interviews WHERE id = ? AND application_id = ?",
                (interview_id, application_id),
            ).fetchone()
            if row is None:
                return jsonify(error="Interview not found for this application."), 404
            assignments = ", ".join(f"{field} = ?" for field in data)
            connection.execute(
                f"UPDATE interviews SET {assignments} WHERE id = ? AND application_id = ?",
                (*data.values(), interview_id, application_id),
            )
            row = connection.execute(
                "SELECT id, application_id, interview_date, type FROM interviews WHERE id = ?",
                (interview_id,),
            ).fetchone()
        return jsonify(interview=interview_json(row))

    @app.delete("/applications/<int:application_id>/interviews/<int:interview_id>")
    def delete_interview(application_id, interview_id):
        with connect_db(get_database_path()) as connection:
            cursor = connection.execute(
                "DELETE FROM interviews WHERE id = ? AND application_id = ?",
                (interview_id, application_id),
            )
            if not cursor.rowcount:
                return jsonify(error="Interview not found for this application."), 404
        return "", 204


    if app.config.get("PUBLIC_DEMO"):
        @app.post("/demo/reset")
        def reset_demo():
            # The hosted request hook selects the visitor and enforces CSRF.
            app.extensions["demo_sessions"].reset(g.demo_visitor)
            return jsonify(message="Your demo has been reset to fictional sample data.")

    return app


if __name__ == "__main__":
    create_app().run()
