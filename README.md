# Internship Application Tracker

A beginner-friendly Rutgers Blueprint Fellowship backend project for a team of
three. Built with Python, Flask, and SQLite to practice REST APIs and SQL JOINs.

## Setup and run

Use Python 3.11 or newer. From the project directory:

```sh
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python -m flask --app app init-db
python -m flask --app app migrate-statuses
python -m flask --app app migrate-resources
python -m flask --app app run
```

If `.venv` already exists, activate it and skip the first command.
The initialization command creates `instance/tracker.db` and missing tables.
It preserves existing data; it does not migrate changed table definitions.
The development server runs at `http://127.0.0.1:5000`. Stop it with Ctrl+C.

Open `http://127.0.0.1:5000/` in your browser to view the dashboard.
The ScarletTrack dashboard loads existing applications automatically. Use
**Add Application** to open a form, enter the company and position, select a
status, and save. Applied Date defaults to today's local date; notes are optional.
The form sends JSON to `POST /applications`, then reloads `GET /applications`
after a successful save. Failed requests leave your inputs in place and show
an error. Submission is disabled while saving to prevent duplicate requests.
JavaScript fetches `GET /applications`, reads its `applications` array, and
renders rows safely with `textContent`, newest-first by default or in the selected
column sort order. Null notes
appear as an em dash. Loading, empty, and failed-request messages are included.
On small screens, scroll the table horizontally to view all columns.

### Searching and filtering applications

Use **Search applications** above the table to find part of a company name or
position title. Results update as you type, ignore capitalization, and ignore
leading/trailing spaces. Text search runs locally on the retrieved records;
it does not send search text to the server.

Choose **Application status** to narrow the list using the existing
`GET /applications?status=...` API. All Statuses is the default; all six statuses
are available. Search and status combine: a row must match both. Matching rows
keep the selected column sort order (newest applied date first by default).

**Clear Filters** resets both controls. **Showing X of Y applications** reports
the displayed count against the total before either filter. A separate unfiltered
application read supplies that total when a status is selected. Empty databases,
no matching results, loading, and failed requests have distinct messages.

Adding or editing preserves both controls and refreshes the filtered results.
An edited application may disappear from view if it no longer matches; clear
filters to find it again. Older API responses cannot overwrite newer selections.
Statistics always reflect all applications and never change merely because a
search term or status filter changes. Filters last for the current page session;
reloading the page resets them.

Manual checks:

1. Type a partial company name or position with mixed case and surrounding spaces.
   Verify matching rows and their ordering, with no search submission required.
2. Select each status, then combine a status with a search term. Check the count
   and verify that statistics still show the same global totals.
3. Search for an unmatched term, then use Clear Filters. Check that both controls
   reset and the full list returns. An empty database should show the empty state.
4. Add or edit with filters active. Verify both controls remain selected and the
   updated record appears only if it still matches.
5. Use browser network throttling and change statuses rapidly. The last selection
   must win. Simulate a failed application request; the error must not appear as
   an empty database or no-match result. Check narrow/mobile widths and labels.

### Spreadsheet-style editing and Quick Add

Select a Company, Position, Status, Applied Date, or Notes cell to edit it in
place. Text inputs, a status dropdown, a date picker, and a multiline notes editor
appear only while editing. Tab to a cell and press Enter, Space, or F2 to activate
it using the keyboard. Resource links and action buttons stay separate from cell
editing. Only one cell editor is active at a time.

| Key or action | Behavior |
| --- | --- |
| Enter | Save the changed field and return focus to its cell. |
| Tab / Shift+Tab | Save and activate the next / previous editable cell. |
| Shift+Enter in Notes | Insert a new line. |
| Escape / Cancel | Discard the active edit and restore its original value. |
| Click outside | Save; internal Save/Cancel clicks do not send duplicate requests. |
| Retry / Enter after an error | Retry the retained attempted value. |

Inline saves send just one field to `PATCH /applications/<id>`. Unchanged values
send no request. Saving/Saved feedback distinguishes pending and completed writes.
Failures retain the attempted value and show an error, with Retry and Cancel
available; no failed change is presented as saved. Finish or cancel an edit before
switching to another cell, sorting, or opening a dialog. Basic edits leave resource
links and interview relationships intact.

Saved values update the cached application and rebuild only its changed row;
unchanged rows and their expanded resource panels are reused. Status saves refresh
global statistics; company/position saves refresh upcoming descriptions. Search
and status filters are reapplied after saving. If the row no longer matches, it
disappears only after the save succeeds; keyboard navigation moves to a surviving
neighbor or back to Search. Filtering and sorting never change global statistics.

Click Company, Position, Status, or Applied Date headers to toggle ascending and
descending sort. Text and status sorts are alphabetical and ignore capitalization;
dates sort chronologically. Equal values use higher application ID first. Arrows
and `aria-sort` expose the selected order. Sort selection survives search, status
filters, adds, edits, deletion, and refreshes during this page session. A page
reload restores newest applied date first. Clear Filters does not reset sorting.

**Quick Add** creates an application using only company and position. Press Enter
in either field or select Add. Status defaults to Applied and the date to today
in the device's local timezone. Empty/whitespace-only values are rejected. Inputs
are disabled during saving, retained on failure, and reset on success. The list,
statistics, and upcoming interviews refresh while keeping selected filters/sort.
The full Add Application and Edit dialogs remain available for detailed notes,
multiple fields, and resource links.

Manual checks (use the temporary server under Management testing to avoid changing
your regular database):

1. Edit each of the five fields. Check Enter, outside-click save, Escape, and
   unchanged values. Use Shift+Enter to add a notes line, then Enter to save it.
2. Use Tab/Shift+Tab across cells, including row boundaries. Confirm one active
   editor and visible focus. Edit status or company so a row stops matching a
   filter/search; verify it disappears only after successful saving.
3. Throttle the network and press Enter while clicking outside: expect one PATCH
   containing only the changed field. Go offline, attempt a save, and verify the
   value remains with Retry/Cancel controls. Restore connectivity and retry.
4. Sort every supported column in both directions, combine with search/status,
   and add/edit/delete an application. Confirm sorting persists and statistics
   remain global. Check that resource links and interview controls still work.
5. Quick Add using Enter; check Applied/today defaults, reset on success, retained
   values on failure, and one POST for repeated submissions. Confirm the full
   Add/Edit dialogs still prepopulate and preserve resources.
6. Check mobile horizontal scrolling, date/select editors, notes height, touch
   Save/Cancel controls, and sticky headers.

### Editing dialogs and live statistics

Use the **Edit** button on an application row to open the same accessible dialog
used for adding applications. The dashboard first loads the current application
with `GET /applications/<id>`, then fills the form. Saving sends only changed
fields to `PATCH /applications/<id>`. Cancel, Close, or Escape sends no update.
Failed saves preserve your entries and show the backend error. Save is disabled
while a request is in progress. Closing returns keyboard focus to the triggering
button; after a successful edit and table refresh, focus returns to its new Edit
button.

The summary cards use `GET /statistics` to show Total Applications, Assessments,
Interviews, and Offers. Interviews counts applications in **Interview** status,
not scheduled interview records. The six-status breakdown shows counts and
proportions using native accessible meters, with the same colors as status badges.
Statistics load independently from the application list and refresh after each
successful add or edit. Empty databases display zero counts; request failures
show a message instead of fabricated or stale totals.

Editing also loads the original job posting URL, application portal URL, and all
labeled email links. Use the same optional resources section to update or clear
URLs and add, edit, or remove email rows. Unchanged fields are omitted from PATCH,
including unchanged resources. When email rows change, the complete updated
`email_links` array is sent, because the API replaces that collection atomically.
Removing every email row sends `[]`. Saving without changes simply closes the
dialog without a write. Cancel, Close, and Escape never save changes.

Manual testing:

1. Start Flask and open `http://127.0.0.1:5000/`. Confirm live cards and all six
   status labels; an empty database should display zeros.
2. Add an application, then verify the list, total, and corresponding status count
   refresh without reloading the page.
3. Select Edit. Verify the latest company, position, status, date, and notes appear.
   Change the status and save; verify both the row and status counts update.
   Verify the posting/portal URLs and all email rows are prefilled. Edit only notes,
   save, and confirm every resource remains intact.
4. Open Edit again. Change fields and Cancel, Close, or press Escape. Reopen to
   confirm no change was saved. Check Tab/Shift+Tab and returned keyboard focus.
5. Go offline in browser developer tools after opening Edit. Attempt a save:
   the dialog should remain open with your entries and an error. Restore connectivity.
6. Test at desktop and narrow mobile widths. Check table scrolling, compact Edit
   buttons, stacked cards, and accessible status labels and meters.
7. Edit both URLs, clear one URL, rename an email, remove an email, and add another.
   Save and reopen to confirm the values. Remove all emails and save; confirm the
   Important Emails panel disappears. A partial email row should block saving.
8. Go offline after editing resources and attempt a save. Verify every resource
   input remains. Restore connectivity and retry. Use browser network throttling
   to confirm repeated Save clicks produce only one PATCH.
9. With no applications, confirm zero statistics and no invalid meter values.
   Simulate a failed `/statistics` request: the table should remain available and
   statistics should display an error rather than fabricated or stale totals.

Automated tests use temporary databases. If Node.js is already available, optional
JavaScript logic checks can be run with `node tests/test_dashboard_ui.js`; these
use a DOM stand-in and do not replace manual browser accessibility/layout checks.

```sh
curl -i http://127.0.0.1:5000/health
```

Expected: HTTP 200 with `{"status":"ok"}`. This endpoint checks that the API
is running; it does not check the database. Application CRUD routes are described below.

## Files

| File | Purpose |
| --- | --- |
| `app.py` | App factory, JSON health route, and `init-db` command with readable failure messages. |
| `templates/index.html` | Dashboard page with the applications table and loading, empty, and error states. |
| `static/style.css` | Light dashboard styling, distinct status colors, and a responsive table container. |
| `static/script.js` | Fetches `/applications` and safely displays its JSON data using `textContent`. |
| `static/spreadsheet.js` | Inline editors, keyboard navigation, column sorting, and Quick Add using existing APIs. |
| `static/transfer.js` | Accessible CSV/paste import preview, column mapping, row selection, and CSV downloads. |
| `spreadsheet_io.py` | Standard-library CSV/TSV parsing, normalization, duplicate preview, and safe CSV output. |
| `tests/test_spreadsheet_io.py` | Import/export and rollback tests using temporary SQLite databases. |
| `tests/test_transfer_ui.js` | Import/export workflow checks using the shared DOM stand-in. |
| `tests/test_spreadsheet_ui.js` | Spreadsheet behavior checks using the shared dependency-free DOM stand-in. |
| `static/management.js` | Application deletion, interview management dialogs, and the global upcoming schedule. |
| `tests/test_interview_management.py` | Interview ownership, validation, chronological ordering, and protected application deletion. |
| `tests/test_management_ui.js` | Management behavior checks with the existing DOM stand-in. |
| `tests/test_frontend.py` | Checks the dashboard title, page response, asset links, and static file delivery. |
| `database.py` | Opens and closes SQLite connections, enables foreign keys, commits successful transactions, rolls back failures, and initializes the schema. Errors propagate to the caller. |
| `resource_links.py` | Resource URL validation, email replacement, and batched email reads. |
| `tests/test_resources.py` | Resource API behavior and migrations tested only on temporary SQLite databases. |
| `tests/test_applications.py` | Application CRUD, validation, transactions, and status migration tests. |
| `schema.sql` | Companies, applications, and interviews tables, constraints, and foreign-key indexes. |
| `requirements.txt` | Flask, the only direct third-party dependency; pip installs its dependencies automatically. SQLite and unittest are included in Python. |
| `.gitignore` | Excludes the virtual environment, local databases, secrets files, and Python cache files. |
| `AGENTS.md` | Project conventions for future coding assistants and contributors. |
| `tests/test_app.py` | Tests the endpoint, initialization, safe SQL values, JOINs, persistence, foreign keys, rollback, and CLI error handling using temporary databases. |
| `README.md` | Setup, architecture, examples, tests, and suggested next steps. |

## Database basics

One company can have many applications. Each application must reference an
existing company. Each application can have many interviews, and each interview
must reference an existing application. Deleting a company with applications or
an application with interviews is restricted. This is a single-user app; no users
table or authentication is needed. Company websites and application notes are optional.
API statuses are `Applied`, `Assessment`, `Interview`, `Offer`,
`Rejected`, and `Withdrawn`. Legacy lowercase database values remain supported
and are displayed with the API labels. New API writes require the exact labels above. `applied_date` is a text date, defaulting to today's UTC date in
`YYYY-MM-DD` format. Store interview dates as ISO 8601 text (for example,
`2026-11-20T14:00:00-05:00`) and types as text (for example, `technical`
or `behavioral`). The interview API validates dates; SQLite does not enforce
their format. Interview types are not restricted to a fixed list.

Always bind data values with placeholders, including values coming from HTTP
requests. Example after initializing the database:

```python
from database import connect_db

with connect_db("instance/tracker.db") as connection:
    company = connection.execute(
        "INSERT INTO companies (name) VALUES (?)", ("Example Company",)
    )
    connection.execute(
        "INSERT INTO applications (company_id, position) VALUES (?, ?)",
        (company.lastrowid, "Backend Intern"),
    )
    rows = connection.execute(
        "SELECT a.id, c.name, a.position, a.status "
        "FROM applications AS a JOIN companies AS c ON a.company_id = c.id "
        "WHERE a.status = ?",
        ("applied",),
    ).fetchall()
    for row in rows:
        print(dict(row))
```

The connection helper commits on success, rolls back on failure, and closes
the connection. Schema initialization uses a trusted local SQL file; never
pass user input to `executescript`. Future routes should catch expected database
errors and return clear JSON errors without exposing SQL or internal details.

## Tests

```sh
python -m unittest discover -s tests -v
```

Tests use temporary databases and do not modify `instance/tracker.db`.

### Manual dashboard checklist

Start the server using the setup commands and open `http://127.0.0.1:5000/`.
Manual form submissions create real application records in your configured database.

- Check ScarletTrack branding, the tagline, scarlet buttons, company initials,
  status text/colors, and the student-built footer.
- Open Add Application. Verify Applied is selected and the date matches your
  local calendar. Check all six statuses and optional notes.
- Use Tab and Shift+Tab to navigate within the dialog. Check initial company-field
  focus, Escape, Cancel, and Close; focus should return to Add Application.
- Submit empty fields, whitespace-only company/position, and an invalid date;
  verify validation prevents saving.
- Save a valid application. Check the saving state, success message, closed/reset
  form, and refreshed table. Double-click Save and check that only one POST occurs.
- In browser developer tools, go offline after opening the form and submit.
  Check the error, preserved inputs, and enabled Save button; restore connectivity.
  A backend error should also appear as plain text without clearing the form.
- Check notes such as `<b>hello</b>` display literally as text. Check empty notes
  display an em dash and company names with multiple words have initials.
- Test desktop and narrow mobile widths (for example, 375px): table scrolling,
  full-width Add button, stacked form fields, scrollable dialog, and visible actions.
- Verify existing loading/empty/error states and that status remains understandable
  without relying on color. Statistics, Edit, search, and filtering are available;
  deletion and interview management are also available through their row actions.

## Two-week scope

In week one, split work across company routes, application routes, and
validation/tests. Agree on request and response shapes together. In week two,
add JOIN-based application listings, status filtering, integration tests, and
documentation. Keep authentication and additional frameworks
outside this initial scope.

## Application API (Step C)

For a fresh database, run `init-db`. For an existing database with the original
status constraint, back it up and run:

```sh
python -m flask --app app migrate-statuses
```

This explicit, repeatable migration expands only the application status choices.
It preserves company, application, and interview records, IDs, and relationships.
It rebuilds only the applications table because SQLite cannot alter a CHECK
constraint directly. It preserves all existing columns, application indexes and
triggers, and dependent interview/email records. Foreign keys are disabled only
on the migration connection before its transaction, preventing accidental cascade
deletions; integrity is checked before commit and enforcement restored afterward.
Normal app connections always enable foreign keys. Initialization alone does not
migrate old constraints. Unsupported custom schemas fail without committing changes.

| Method and path | Behavior | Success |
| --- | --- | --- |
| GET /applications | List applications with company names using a JOIN, newest applied_date first; higher ID breaks date ties. | 200 |
| GET /applications/1 | Get one application with its company name. | 200 |
| POST /applications | Create an application and reuse or create its company. | 201 |
| PATCH /applications/1 | Update only the supplied fields. | 200 |
| DELETE /applications/1 | Delete an application if it has no interviews; keep its company. | 204, empty body |

POST requires `company_name`, `position`, `status`, and `applied_date`.
`notes` is optional and accepts text or null. The resource fields described below
are also optional. PATCH accepts any non-empty subset of supported fields;
unknown fields are rejected. Company names and positions
are trimmed. Company matching ignores surrounding whitespace and capitalization
(including Unicode case folding). Existing duplicates are not removed; the
oldest matching company is reused. Dates must be real calendar dates written
exactly as YYYY-MM-DD. Status labels are case-sensitive.

Writes use one transaction for company lookup/creation and application changes.
An immediate SQLite transaction serializes writes so simultaneous API requests
do not create the same company. No company management endpoints are included.

Example requests (start the Flask server first):

```sh
curl -i -X POST http://127.0.0.1:5000/applications \
  -H 'Content-Type: application/json' \
  -d '{"company_name":"Example","position":"Backend Intern","status":"Applied","applied_date":"2026-11-17","notes":"Referral"}'

curl http://127.0.0.1:5000/applications
curl http://127.0.0.1:5000/applications/1

curl -X PATCH http://127.0.0.1:5000/applications/1 \
  -H 'Content-Type: application/json' \
  -d '{"status":"Interview"}'

curl -i -X DELETE http://127.0.0.1:5000/applications/1
```

POST returns 201, a Location header such as /applications/1, and:

```json
{
  "application": {
    "id": 1,
    "company_id": 1,
    "company_name": "Example",
    "position": "Backend Intern",
    "status": "Applied",
    "applied_date": "2026-11-17",
    "notes": "Referral",
    "job_posting_url": null,
    "application_portal_url": null,
    "email_links": []
  }
}
```

Single GET and PATCH return the same object envelope. PATCH returns updated values.
The list returns `{"applications":[...]}`, or `{"applications":[]}` when empty.
IDs depend on existing records; use the ID returned by POST in later requests.

Errors consistently use an `error` field:

- 400: invalid JSON/body, missing/unknown fields, invalid status or date.
- 404: `{"error":"Application not found."}`
- 409: `{"error":"Application has related interviews and cannot be deleted."}`
- 500: `{"error":"Database operation failed."}` for unexpected database errors;
  internal details are logged only on the server.

## Interview API

Use the ID of an existing application in these paths. The dashboard's
**Interviews** action lists, adds, edits, and deletes interviews for that application.

### POST /applications/<id>/interviews

Create an interview with a JSON body containing exactly `interview_date` and
`type`. Both are required nonempty strings. The date accepts `YYYY-MM-DD` or an
ISO 8601 datetime containing `T`; include a timezone offset when relevant.
The type is trimmed and can be any nonempty description, such as `Technical`.

```sh
curl -i -X POST http://127.0.0.1:5000/applications/1/interviews \
  -H 'Content-Type: application/json' \
  -d '{"interview_date":"2026-11-30T14:00:00-05:00","type":"Technical"}'
```

Returns HTTP 201:

```json
{
  "interview": {
    "id": 1,
    "application_id": 1,
    "interview_date": "2026-11-30T14:00:00-05:00",
    "type": "Technical",
    "date_only": false,
    "scheduled_at": "2026-11-30T19:00:00+00:00"
  }
}
```

Malformed JSON, missing/extra fields, blank values, or invalid dates return
HTTP 400 with `{"error":"..."}`. A valid request for a missing application
returns HTTP 404 with `{"error":"Application not found."}`. Creating an
interview does not change the application's status.

### GET /applications/<id>/interviews

No request body is needed:

```sh
curl http://127.0.0.1:5000/applications/1/interviews
```

Returns HTTP 200 with interviews ordered by their normalized UTC schedule,
then `id` ascending. Offset differences are taken into account rather than
sorting the raw text:

```json
{
  "interviews": [
    {
      "id": 1,
      "application_id": 1,
      "interview_date": "2026-11-30T14:00:00-05:00",
      "type": "Technical",
      "date_only": false,
      "scheduled_at": "2026-11-30T19:00:00+00:00"
    }
  ]
}
```

An existing application with no interviews returns `{"interviews":[]}`.
A missing application returns HTTP 404 with
`{"error":"Application not found."}`. Applications with interviews cannot be
deleted: `DELETE /applications/<id>` returns HTTP 409.

## Statistics API

### GET /statistics

Return the total application count and counts for all six statuses. No request
body or query parameters are required. These are application counts, so multiple
interviews or email links do not increase them.

```sh
curl http://127.0.0.1:5000/statistics
```

Returns HTTP 200:

```json
{
  "total_applications": 6,
  "by_status": {
    "Applied": 3,
    "Assessment": 0,
    "Interview": 2,
    "Offer": 1,
    "Rejected": 0,
    "Withdrawn": 0
  }
}
```

Every status is included even when its count is zero. Legacy stored statuses
are combined with their current labels (for example, `interviewing` counts as
`Interview`). An empty database returns a total of zero and zero for every
status. The dashboard displays these values in its summary cards and breakdown.

Unexpected database failures in interview or statistics requests return HTTP 500
with `{"error":"Database operation failed."}`.

## Application resources (Task 5B)

Each application can store an original job posting, an application status portal,
and up to 20 labeled email web links. The Add Application form keeps these in a
collapsed **Application Resources (Optional)** section. Blank email rows are
ignored; partially completed rows must be completed or removed. The table shows
only available resources. Expand **Important Emails (N)** to view saved labels.
External links open in new tabs with `noopener noreferrer`. No external pages
are fetched, scraped, monitored, or synchronized by this app.

### Migration instructions for an existing database

For an existing database, stop the Flask server, review the changes, and create
a backup before running migrations. These commands operate on the default
`instance/tracker.db`. Both migrations can be run whether the database still
needs upgrading or has already been upgraded; repeated runs preserve existing
data. For a new database, use `init-db` as described below.

Activate the virtual environment and create a uniquely named SQLite backup:

```sh
source .venv/bin/activate
python - <<'PY'
from pathlib import Path
from uuid import uuid4
from database import connect_db

source_path = Path("instance/tracker.db").resolve()
if not source_path.is_file():
    raise SystemExit("Existing database not found; use init-db for a fresh database.")
backup_path = source_path.with_name(f"tracker-before-resources-{uuid4().hex}.db")
with connect_db(source_path) as source:
    with connect_db(backup_path) as backup:
        source.backup(backup)
print(f"Backup saved: {backup_path}")
PY
python -m flask --app app migrate-statuses
python -m flask --app app migrate-resources
```

Both migration commands are idempotent and safe in either order. The resource
migration inspects `PRAGMA table_info(applications)` and uses `ALTER TABLE ADD COLUMN`
only for missing URL columns, then creates the email table/index if absent. All
changes occur in a transaction; integrity failures roll back the migration.
It preserves application IDs, company records, statuses, notes, and interviews.
The status migration also preserves resources if they already exist, avoiding
`ON DELETE CASCADE` losses during its parent-table replacement.

Verify integrity and then restart the server:

```sh
python - <<'PY'
from database import connect_db
with connect_db("instance/tracker.db") as connection:
    assert connection.execute("PRAGMA foreign_keys").fetchone()[0] == 1
    violations = connection.execute("PRAGMA foreign_key_check").fetchall()
    assert not violations, [tuple(row) for row in violations]
    print("Foreign keys enabled; no integrity violations.")
PY
python -m flask --app app run
```

For a genuinely new database, `python -m flask --app app init-db` includes the
resource columns, email table, constraints, and index automatically. Do not
delete an existing database to upgrade it.

### API fields and validation

Existing requests and response wrappers continue to work. Each returned application
now also contains `job_posting_url` and `application_portal_url` (null when missing)
and `email_links` (an empty array when missing). Emails contain `label` and `url`
in saved order. Lists still use the company JOIN, date/ID ordering, and existing
status filter. Email reads are batched rather than performed once per application.

- URLs: HTTP or HTTPS, absolute, with a valid hostname; maximum 2048 characters.
  Credentials, unsupported schemes, whitespace inside URLs, bad ports, and malformed
  URLs are rejected with HTTP 400. Surrounding whitespace is trimmed.
- Posting/portal URLs accept null or blank strings to clear them.
- Email entries must contain exactly `label` and `url`; labels are trimmed,
  nonempty, and at most 120 characters. Up to 20 entries are allowed.
- PATCH preserves omitted fields. Providing `email_links` replaces the entire
  collection atomically; `[]` clears it. Application/company changes and email
  replacements roll back together if any write fails.
- Deleting an application cascades to its emails. Existing interview references
  still prevent deletion with HTTP 409; those email links remain intact.

Example POST body (send to `/applications` with `Content-Type: application/json`):

```json
{
  "company_name": "Goldman Sachs",
  "position": "Engineering Summer Analyst",
  "status": "Assessment",
  "applied_date": "2026-11-23",
  "notes": "Complete assessment before deadline",
  "job_posting_url": "https://example.com/jobs/123",
  "application_portal_url": "https://example.com/applications",
  "email_links": [
    {"label": "Assessment invitation", "url": "https://mail.google.com/mail/u/0/#inbox/example"},
    {"label": "Recruiter follow-up", "url": "https://outlook.office.com/mail/inbox/id/example"}
  ]
}
```

### Adding email links manually and privacy

Open the message in Gmail, Outlook, or another webmail service, copy its address
from the browser address bar, and paste it with a descriptive label. Use the
message's web URL, not a `mailto:` address. Opening a saved link may require being
signed into the same email account/profile; links can expire or change. These
example URLs are placeholders, not working messages. No email access is granted
to ScarletTrack, and it cannot read messages or automatically track status.

URLs and labels are stored as plain text in SQLite and backups. They can reveal
email message identifiers, private portal paths, or tokens. Avoid password-reset
links, sign-in links, and URLs with sensitive access tokens. This single-user app
has no authentication or encrypted storage: anyone with access to the app/database
can see saved resources. Keep it local and do not share databases or backups.

### Manual resource checklist

- Create an application with the resources section untouched; save successfully.
- Add a posting URL, portal URL, and multiple labeled emails. Add/remove a blank
  row; confirm blank rows are ignored and partial rows show a validation error.
- Confirm resource values remain after a failed request and dynamic rows reset
  after a successful save. Check keyboard navigation within the scrollable dialog.
- Confirm Job Posting/Check Status open in new tabs. Expand Important Emails
  using keyboard Enter/Space and open labeled links; check the email count.
- Check links/labels such as `<b>Invitation</b>` render as plain text. Unsafe
  schemes such as `javascript:` must not save or become clickable.
- Check narrow mobile layouts and horizontal table scrolling. Statistics, Edit,
  search, filtering, interview management, and confirmed deletion are available.

## Final application and interview management

### Deleting an application

Select **Delete** on a row. The confirmation identifies the company and position
and warns that deletion is permanent, including saved application resource links.
Cancel or Escape performs no write. Confirming calls the existing
`DELETE /applications/<id>` endpoint. HTTP 204 is handled without parsing JSON.
Save/delete controls are disabled during a request to prevent duplicate actions.

An application with interviews still returns HTTP 409. The dialog explains that
you must remove its interviews through **Interviews** first; it never deletes
interviews automatically. HTTP 404 and network/server failures leave a useful
error in the confirmation dialog. After successful deletion, the application list,
global statistics, and upcoming interviews refresh, preserving search and status
filters. The company record is retained, and application email links cascade.

### Managing interviews

The **Interviews** button opens a keyboard-accessible dialog identifying the company
and position. All interview records are listed, including past records. Use
**Add Interview**, or an interview's **Edit** button, to enter a required date,
optional time, and required type. Suggested types are Technical, Behavioral,
Recruiter Screen, and Final Round, but custom text is accepted.

Failed saves retain the entered date, time, and type. Canceling the form does not
save, and Close/Escape returns to the application row. Interview deletion has a
separate confirmation. Successful interview writes refresh the interview list and
upcoming section; they never change the application's status. The statistics
Interview card still counts applications in Interview status, not interview rows.

### Dates, timezones, and upcoming interviews

- The original `interview_date` text is preserved; no schema migration is needed.
  Responses add `date_only` and `scheduled_at` (an offset-aware UTC ISO datetime)
  so clients can safely compare schedules without mixing naive and aware values.
- Date-only records are all-day in **America/New_York**, the Rutgers calendar
  timezone. They sort at midnight there and remain upcoming for their whole day.
- Legacy datetimes without an offset are interpreted in America/New_York,
  including its daylight-saving offset. Ambiguous legacy fall-back times use the
  first occurrence. Supply an explicit offset through the API for precision at
  daylight-saving boundaries; timezone-free text cannot express that distinction.
- Explicit-offset datetimes retain their actual instant. Lists sort by that
  instant, then interview ID. Timed interviews are upcoming only until their time.
- The browser displays timed records in the **device's local timezone**, showing
  the timezone abbreviation. Form date/time inputs use that same device timezone
  and save an explicit UTC timestamp. Date-only records retain the literal date.
  Type-only edits omit the date, preserving its original timezone/precision. Local
  times skipped by the spring clock change are rejected in the form; an ambiguous
  fall-back time uses the browser's first occurrence unless supplied via the API.

**Upcoming Interviews** shows up to five today/future schedules, in chronological
order, from all applications regardless of list filters. One global joined read
avoids a request for each application. Empty and failed-request messages are
distinct. It refreshes on page load and after successful application or interview
writes; it does not poll or automatically refresh as the clock advances. Refresh
the page for a time-based update when no write has occurred.

### Additional interview endpoints

`PATCH /applications/<application_id>/interviews/<interview_id>` accepts a
nonempty subset of `interview_date` and `type`, using the same validation as POST.
Omitted fields stay unchanged. Unknown fields, malformed JSON, invalid dates, and
blank types return HTTP 400. A valid update returns HTTP 200 with the existing
`{"interview": {...}}` envelope, including `date_only` and `scheduled_at`.

```sh
curl -X PATCH http://127.0.0.1:5000/applications/1/interviews/1 \
  -H 'Content-Type: application/json' -d '{"type":"Final Round"}'
curl -i -X DELETE http://127.0.0.1:5000/applications/1/interviews/1
```

`DELETE /applications/<application_id>/interviews/<interview_id>` returns HTTP 204
with no body. Both endpoints enforce ownership: a missing application/interview,
or an interview belonging to another application, returns HTTP 404 with
`{"error":"Interview not found for this application."}`.

`GET /interviews` takes no body and returns every interview joined with its
company name and position, chronologically ordered. List filters are not applied.

```json
{
  "interviews": [
    {
      "id": 1,
      "application_id": 1,
      "company_name": "Example",
      "position": "Backend Intern",
      "interview_date": "2026-12-01",
      "type": "Technical",
      "date_only": true,
      "scheduled_at": "2026-12-01T05:00:00+00:00"
    }
  ]
}
```

### Management testing

```sh
python -m unittest discover -s tests -v
node tests/test_dashboard_ui.js
node tests/test_management_ui.js
node tests/test_spreadsheet_ui.js
node tests/test_transfer_ui.js
```

All Python writes use temporary databases. JavaScript suites use a DOM stand-in,
not a real browser. For manual testing without touching your normal database,
start an isolated development server:

```sh
source .venv/bin/activate
python - <<'PY'
from pathlib import Path
from tempfile import TemporaryDirectory
from app import create_app
from database import init_db
with TemporaryDirectory() as directory:
    path = Path(directory) / "manual-test.db"
    init_db(path)
    create_app({"DATABASE": str(path)}).run(port=5001, use_reloader=False)
PY
```

Open `http://127.0.0.1:5001/`. This temporary data disappears when the server stops.

1. Add applications with resources, then add date-only and timed interviews,
   including a custom type. Confirm prepopulation and type-only edits preserve dates.
2. Verify upcoming shows today's all-day records, excludes elapsed timed records,
   and caps at five ordered entries. Check search/status filters do not alter it.
3. Change interview dates and delete an interview after confirming. Check the list
   and upcoming section refresh, while application status/count semantics remain.
4. Attempt application deletion with an interview: expect 409 guidance and no
   lost data. Remove its interviews, then delete the application. Check statistics,
   list counts, active filters, and resource removal.
5. Cancel each deletion, including via Escape. Confirm nothing changes. Check Tab,
   Shift+Tab, initial Cancel focus, and focus restoration after closing dialogs.
6. Go offline after opening a form and attempt a save/delete. Check errors, retained
   inputs, and re-enabled controls. Restore connectivity. Throttle the network and
   double-click Save/Delete to verify one request only.
7. Check desktop/mobile layouts, table scrolling, long company/type text, safe
   literal text rendering, and clear all-day/local-time labels.

## Spreadsheet import, export, and bulk paste (Task 9B)

No schema migration or new dependency is required for this feature. Imports create
new applications only; they never update existing applications or their notes,
statuses, resources, or interviews. There is no direct spreadsheet synchronization
or account connection.

### Move a tracker from Google Sheets or Excel

1. In Google Sheets, choose **File → Download → Comma-separated values (.csv)**
   for the current sheet. In Excel, use **Save As → CSV UTF-8 (Comma delimited)**.
   Include a column-header row. Only comma-delimited UTF-8 CSV is accepted here;
   a UTF-8 BOM is supported. Convert other encodings/formats first.
2. Alternatively, copy a rectangular spreadsheet range including its header row.
   Select **Import → Paste from spreadsheet** and paste the copied cells. This
   mode reads tab-separated text with quote-aware parsing, including multiline cells.
3. Select **Import** near Add Application, choose the file or paste text, and select
   **Read & Preview**. Opening Import first attempts to save an active inline edit;
   if that save fails, the editor remains available and Import does not open.
4. Review the automatically recognized columns. Use **Map columns** for unfamiliar
   headers, or leave irrelevant source columns unmapped. Each source column may
   map to one application field; company and position must have nonempty values.
   After changing the source or mapping, preview again before importing.
5. Review total, valid, invalid, duplicate, and defaulted-row counts. The table shows
   normalized values, row-specific errors, potential duplicates, and fields given
   defaults. Valid includes potential duplicates; it does not mean every valid row
   is selected. Blank rows are ignored. Row numbers count parsed spreadsheet
   records including the header, rather than physical text lines inside quoted notes.
6. Uncheck rows to skip them. Invalid rows cannot be selected. Potential duplicates
   are skipped by default; enable **Include potential duplicates** only when these
   are legitimate separate applications. Select **Import Selected** to write.

Cancel/Close/Escape before confirmation creates no records. Invalid nonempty
values are never silently replaced. Correct the source file/paste or mappings and
preview again. Failed submissions retain the preview and source. The final import
rechecks validation and duplicates; a newly detected duplicate may be skipped even
if it was not flagged in the earlier preview.

The success summary reports imported and skipped counts. The list, global
statistics, and upcoming interviews refresh while preserving search, status, and
sorting. If imported records are hidden by active filters, the summary says so.
Clear Filters to find them. There is no automatic undo for a confirmed import.

### Supported headers and values

Headers ignore capitalization, extra whitespace, and underscores/hyphens. When
multiple headers match a field, the first is chosen automatically; manual mapping
can change that choice. Unmapped source columns are ignored.

| Application field | Recognized column names |
| --- | --- |
| Company | Company, Company Name, Employer |
| Position | Position, Role, Job Title, Internship |
| Status | Status, Application Status |
| Applied Date | Applied Date, Date Applied, Application Date, Date |
| Notes | Notes, Comments |
| Job Posting URL | Job Posting, Job URL, Job Posting URL |
| Application Portal URL | Application Portal, Portal URL, Application Portal URL |

Company and position are required. Missing/blank status defaults to **Applied**;
missing/blank date defaults to **today in the importing browser's local timezone**.
Both defaults are identified in the preview. API clients supply that date explicitly
using `local_date` so server timezone differences do not change it.

Dates accept real `YYYY-MM-DD` and US `MM/DD/YYYY` values, including `M/D/YYYY`.
Two-digit years, day-first formats, free text, and impossible dates are rejected.
The six canonical statuses are recognized case-insensitively, plus these aliases:

| Source status | Normalized status |
| --- | --- |
| Submitted, Application Submitted | Applied |
| OA, Online Assessment | Assessment |
| Interviewing | Interview |
| Offered | Offer |
| Rejection | Rejected |
| Withdrawal | Withdrawn |

Unknown nonempty statuses produce validation errors. Optional URLs use the same
HTTP/HTTPS, hostname, credential, and length validation as the application API.
Notes preserve quoted commas, quotes, Unicode, and line breaks. Quoting is parsed
using Python's `csv` module, not by splitting on commas or tabs.

### Potential duplicate rules and transaction safety

A duplicate key consists of normalized company, position, and ISO applied date.
Company/position comparisons ignore case and collapse surrounding/repeated
whitespace. These are **potential** duplicates, not proof that two roles are the
same. Matches are checked within the source and against existing applications.
Later matching source rows remain flagged even if an earlier row is deselected;
explicit duplicate inclusion permits importing them.

At confirmation, the original text and mapping are parsed and validated again.
A SQLite `BEGIN IMMEDIATE` transaction covers the duplicate recheck, company
reuse/creation, and all selected application inserts. An unexpected database
failure rolls the entire import back. Company matching reuses the existing API's
trimmed, case-insensitive lookup. Explicitly included duplicates create additional
applications; they never overwrite records.

Limits: **1,000 nonblank application rows**, **2 MB of decoded UTF-8 source text**,
100 source columns, and the standard CSV parser's 131,072-character cell limit.
Files are decoded in browser memory and sent as text; uploaded files are not saved
permanently. `.xlsx` workbooks, semicolon-delimited regional CSV, multiple sheets,
interview rows, and labeled email collections are not imported in this version.

### Export and template

Choose **Current view** or **All applications** beside Export, then select
**Export**. Current view includes exactly the visible applications in their selected
sort order. All applications uses the backend's default newest-date/ID order.
Exporting an empty view downloads headers only. Active unsaved inline edits must
save successfully before export. Export does not change the database.

The CSV contains Company, Position, Status, Applied Date, Notes, Job Posting URL,
and Application Portal URL. Standard CSV quoting handles commas, quotes, Unicode,
and multiline notes; output uses CRLF records and a UTF-8 BOM for Excel. The filename
uses the browser's local date: `scarlettrack-applications-YYYY-MM-DD.csv`.

For spreadsheet formula-injection protection, cells beginning with a control
character, or with `=`, `+`, `-`, or `@` after leading whitespace/control characters
or a BOM, receive a leading apostrophe. This is intentional sanitization and can
change literal cell text when read outside a spreadsheet or re-imported; export
is not a lossless archival format.

**CSV export is not a complete database backup.** It excludes associated interviews
and multiple labeled email links. Use the SQLite backup instructions above when
preserving the complete tracker. Exported files may contain personal notes and
private portal URLs; share them carefully.

Within Import, **Download Template** supplies supported headers and one clearly
fictional application. Replace/remove the example before importing your real data.
The template is accepted by ScarletTrack's own preview/import workflow.

### Transfer API endpoints

All POST bodies below use `Content-Type: application/json`. Files are sent as
text, not filesystem paths or executable uploads. Existing application endpoints
and their response wrappers are unchanged.

| Endpoint | Request and response |
| --- | --- |
| `POST /applications/import/preview` | `{text, format, local_date, mapping?}`; returns HTTP 200 with `headers`, `mapping`, `rows`, and `summary`. No writes. |
| `POST /applications/import` | Same source fields plus `selected_rows` and optional boolean `include_duplicates` (default false); returns HTTP 201 with `imported`, `skipped`, `duplicate_skipped`, and `imported_ids`. |
| `POST /applications/export` | `{local_date, application_ids?}`; returns CSV. Omit IDs for all applications; supply ordered distinct IDs for the current view, or `[]` for headers only. At most 10,000 selected IDs. |
| `GET /applications/import/template?local_date=YYYY-MM-DD` | Downloads a fictional CSV template. If omitted, the template date uses the server's current date. |

`format` is `csv` or `tsv`. `local_date` is a valid ISO date representing the
client's local today. An optional mapping uses the seven internal field names
(`company_name`, `position`, `status`, `applied_date`, `notes`, `job_posting_url`,
`application_portal_url`) with zero-based source-column indices or null. Omitted
mapping fields are unmapped. Unknown fields, duplicate mapped columns, malformed
sources/selections, or limits return HTTP 400 with `{"error":"..."}`. Row-specific
validation failures appear in the preview with `valid:false` and `errors`.
Selecting an invalid row in a final import request returns 400 with no inserts.

Example preview request:

```json
{
  "format": "csv",
  "local_date": "2026-11-30",
  "text": "Employer,Role,Status,Date\nExample Company,Backend Intern,OA,11/29/2026\n"
}
```

To import the first data row, send the same body to `/applications/import` with
`"selected_rows":[2]` and `"include_duplicates":false`. Counts marked skipped
include unselected, invalid, and duplicate-skipped source rows. A database error
returns the existing generic HTTP 500 response and rolls back all import writes.

### Transfer testing checklist

Run all Python tests and all JavaScript suites:

```sh
python -m unittest discover -s tests -v
node tests/test_dashboard_ui.js
node tests/test_management_ui.js
node tests/test_spreadsheet_ui.js
node tests/test_transfer_ui.js
```

Use the temporary manual-test server documented above so your regular database
is untouched. JavaScript automated tests use a DOM stand-in, not browser automation.

1. Import the template and paste a headered spreadsheet range containing Unicode,
   a quoted comma, and multiline notes. Check normalized values and defaults.
2. Rename columns to unfamiliar labels, map them manually, and preview again.
   Leave an irrelevant column unmapped. Correct invalid statuses/dates/URLs.
3. Test duplicates within a file and against a previously imported row. Check the
   default skip, explicit inclusion, deselection, and imported/skipped summaries.
4. Cancel a preview and verify no records appear. Simulate offline/server failures
   and check that the source/preview remains available with a useful error.
5. Keep search/status/sort active during import. Confirm preserved controls,
   refreshed statistics, and the hidden-record message when appropriate.
6. Export all and the current view. Open the downloaded CSV in your spreadsheet
   app; check order, quotes, Unicode, multiline notes, and apostrophe sanitization.
7. Check keyboard focus, Escape/Cancel, mobile preview scrolling, and that a failed
   inline save prevents Import from opening without discarding the attempted value.

## Career insights

Expand **Career insights** below the application workspace to see a weekly goal,
weekly activity, current-stage percentages, and **Needs your attention**. Insights
always use all tracked applications, independently of search, status filters, or
sorting. Application and interview saves/deletions, inline edits, Quick Add, and
imports refresh insights. Retry reloads insights after a network failure without
interrupting the table. Older responses cannot overwrite newer insight results.

The weekly target defaults to 10. Set a whole number from 1 to 100; the preference
is stored in this browser's localStorage, not in SQLite or another device. If
browser storage is blocked it lasts only for this session. Progress uses actual
`applied_date` values, including imported/backdated applications, rather than the
number of records created this week. Future dates are excluded from activity.
Weeks run Monday–Sunday; select 4, 6, or 8 weeks. Zero-count weeks remain visible;
the current week is labeled in progress. Each chart bar has a text count and an
accessible label. Interview/Offer percentages are **current status shares of all
tracked applications**, not historical conversion or acceptance rates.

Suggestions use transparent rules, in this order:

- Interview preparation: today through seven calendar days ahead; elapsed timed
  interviews and Rejected/Withdrawn applications are excluded. Existing date-only
  interviews remain all-day dates; legacy naive times use America/New_York, and
  explicit time offsets are respected. Timed dates are compared in the browser's
  timezone. Dates/times use the same display helper as upcoming interviews.
- Assessment: currently Assessment; review instructions or saved emails. There
  are no inferred deadlines.
- Follow-up: currently Applied and at least 14 calendar days old; oldest first.
  “Consider following up” is a suggestion, not an overdue claim.

Five suggestions appear initially; **Show more** expands the list. Their buttons
open the existing application/resources or interview modal directly, even for
rows hidden by filters, without changing those filters. No messages are sent.

### Read-only insights API

```sh
curl 'http://127.0.0.1:5000/insights?local_date=2026-11-30&time_zone=America%2FNew_York'
```

Both query parameters are optional. `local_date` must be ISO `YYYY-MM-DD` (years
0002–9998); `time_zone` must be a valid IANA timezone. Defaults are today's date in
America/New_York. The browser supplies its own date/timezone. Invalid inputs
return HTTP 400 with a JSON `error`. The response contains:

```json
{
  "local_date": "2026-11-30",
  "total_applications": 0,
  "applications_this_week": 0,
  "by_status": {"Applied": 0, "Assessment": 0, "Interview": 0, "Offer": 0, "Rejected": 0, "Withdrawn": 0},
  "current_interview_percent": 0,
  "current_offer_percent": 0,
  "weekly_activity": [{"week_start": "2026-10-12", "week_end": "2026-10-18", "count": 0, "current": false}],
  "suggestions": []
}
```

The example abbreviates `weekly_activity`: real responses always contain eight
weeks, oldest first. Suggestions include `kind`, `application_id`, company and
position; follow-ups add `days_since_applying`; interview suggestions include
existing interview fields and normalized schedule metadata. The endpoint uses
two batch JOIN queries and makes no database changes. No migration is needed.
`career_insights.py` holds calculations; `static/insights.js` renders them and
handles the browser-local goal.

Career resource links were checked against official Rutgers pages on November
30, 2026: [Handshake access](https://careers.rutgers.edu/students-and-alumni/onlinetools),
[Career Exploration and Success](https://careers.rutgers.edu/), and
[career fairs](https://careers.rutgers.edu/career-fairs). Handshake opens Rutgers'
affiliated authentication page; login is handled externally. ScarletTrack does
not authenticate, scrape, sync, or imply official Rutgers affiliation.

### Checking career insights

Run `.venv/bin/python -m unittest discover -s tests -v` and
`node tests/test_insights_ui.js` alongside the four existing JavaScript suites.
JavaScript tests use a DOM stand-in; perform these browser checks on a disposable
test database, not personal records:

1. Open the dashboard, expand Career insights, and check the empty state and zero
   activity. Set a goal; refresh and confirm it persists. Reject 0, 101, fractions,
   and empty input. Check remaining/reached/exceeded messages.
2. Add applications dated this week, last week, and in the future. Check week
   totals, the current-week label, and 4/6/8-week choices. Try a Sunday/Monday
   boundary and applied-date inline edits.
3. Add Applied records 13 and 14 days old, an Assessment, and interviews today,
   seven days ahead, and eight days ahead. Check suggestion eligibility/order;
   elapsed interview times and Rejected/Withdrawn interviews must be excluded.
4. Activate search/status filters. Insights and statistics must remain global.
   Open a suggestion hidden by filters; check its existing resources/interviews,
   cancel, and confirm filters remain unchanged.
5. Create, edit, import, and delete disposable records and interviews. Check that
   insights refresh; existing resource links and interview deletion restrictions
   remain intact. Try Show more, keyboard navigation, and narrow/mobile widths.
6. Simulate an offline insights request in browser developer tools, then Retry.
   The application table must remain usable. Verify no console errors.

To launch a disposable dashboard for those manual checks without touching
`instance/tracker.db`, stop any existing development server, then run:

```sh
.venv/bin/python - <<'PY'
from pathlib import Path
from tempfile import TemporaryDirectory
from app import create_app
from database import init_db

with TemporaryDirectory() as directory:
    database = Path(directory) / "demo.db"
    init_db(database)
    create_app({"DATABASE": str(database)}).run(use_reloader=False)
PY
```

Open `http://127.0.0.1:5000/`. Records entered here are temporary and disappear
when this server exits. No migrations or new dependencies are needed for Task 9C.
