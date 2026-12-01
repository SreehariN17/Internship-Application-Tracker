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
