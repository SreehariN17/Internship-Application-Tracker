# ScarletTrack — Beyond the Spreadsheet

A local internship application workspace built by a three-person student team
for the **Rutgers Blueprint Fellowship Backend Track**. ScarletTrack combines
spreadsheet-style speed with relational data, interview scheduling, organized
resources, and transparent career insights.

Students often spread application details across spreadsheets, email, job sites,
and calendars. ScarletTrack brings those details into one place while keeping
the implementation understandable: Python, Flask, SQLite, and vanilla JavaScript.

**Scope:** a local, single-user learning and portfolio project. Normal local mode has no
accounts or authentication and is not ready for public multi-user deployment.
The optional hosted presentation mode adds a shared Basic Auth gate and CSRF
protection around an isolated temporary dataset; it is not a multi-user service.
The scarlet styling is Rutgers-inspired; this is not an official university
product or an assertion of university endorsement.

## Why beyond a basic spreadsheet?

Spreadsheets can implement many of these workflows with formulas, scripts, and
custom configuration. ScarletTrack packages them together: validated statuses,
linked interview records, safe resource links, import previews, keyboard editing,
and date-based suggestions without requiring users to build those tools first.

## Features

- **Manage applications:** create, edit, and delete; reuse company records across
  case/whitespace variations; six validated statuses; search company/position,
  combine status filters, and sort four columns.
- **Move quickly:** Quick Add defaults to Applied and today's local date. Edit
  company, position, status, applied date, or notes directly in the table. Enter
  saves, Tab/Shift+Tab saves and moves, Escape cancels, and Shift+Enter adds a
  notes line. Leaving a cell saves; failures retain the editor for Retry/Cancel.
- **Organize resources:** optional job posting/portal URLs and up to 20 labeled
  email web links. Full editing supports adding, changing, and clearing resources.
- **Manage interviews:** create, edit, and delete schedules per application;
  view the next five upcoming interviews in a compact, initially collapsed disclosure.
  Its header shows the upcoming count and nearest schedule; expanding it does not
  make another request, and refreshes preserve its open/closed state. Applications with interviews cannot be
  deleted; remove those interviews explicitly first.
- **Transfer spreadsheet data:** UTF-8 CSV upload or tab-separated paste, column
  mapping, read-only preview, validation, duplicate detection, selected-row
  import, downloadable template, and current-view/all-application CSV export.
- **Track progress:** four live statistic cards, all six status breakdowns,
  customizable weekly goals, accessible 4/6/8-week activity charts, assessment
  reminders, follow-up suggestions, and interview preparation reminders.
- **Stay focused:** filters affect the table; statistics and insights remain
  global. Suggestions open existing application/interview dialogs even when a
  table filter hides the application. No messages are sent automatically.

Statuses: **Applied, Assessment, Interview, Offer, Rejected, Withdrawn**.

### Screenshots

Presentation placeholders — replace with real captures of fictional demo data:

- `[Screenshot: desktop application workspace]`
- `[Screenshot: application resources and interview dialogs]`
- `[Screenshot: weekly activity and attention suggestions]`
- `[Screenshot: mobile layout and horizontally scrolling table]`

No screenshots or deployed service are claimed here.

## Stack and architecture

Python 3.11+, Flask and Gunicorn (for the optional hosted demo), SQLite through Python's
standard library, server-rendered HTML, CSS, vanilla JavaScript, unittest, and Git.
Node.js is optional for JavaScript logic tests; there is no npm install or build.
Python installations need IANA timezone data, including `America/New_York`.

```mermaid
flowchart LR
    Browser[HTML / CSS / vanilla JavaScript] -->|Fetch JSON and CSV| Flask[Flask routes: app.py]
    Flask --> Validation[Resource and spreadsheet validation]
    Flask --> Insights[Read-only career calculations]
    Flask --> DB[connect_db: transactions and foreign keys]
    Validation --> DB
    Insights --> DB
    DB --> SQLite[(Local SQLite database)]
```

### Database design

```mermaid
erDiagram
    companies ||--o{ applications : has
    applications ||--o{ interviews : schedules
    applications ||--o{ application_email_links : saves
```

| Table | Columns / behavior |
| --- | --- |
| `companies` | `id`, `name`, nullable `website`; company reuse is handled by the API |
| `applications` | `id`, `company_id`, `position`, `status`, `applied_date`, nullable `notes`, `job_posting_url`, `application_portal_url` |
| `interviews` | `id`, `application_id`, `interview_date`, `type`; FK restricts application deletion |
| `application_email_links` | `id`, `application_id`, `label`, `url`; FK cascades deletion with its application |

Foreign keys are enforced by every regular `connect_db()` connection. Indexed
foreign keys support JOINs. The explicit legacy status migration temporarily
disables foreign keys only on its migration connection, outside the transaction,
then verifies integrity and restores enforcement to avoid cascading data loss.

### Repository layout

```text
app.py                    Flask factory, REST routes, validation, database CLI
database.py              Connection helper, initialization, migrations
schema.sql               Fresh database tables, constraints, indexes
resource_links.py        HTTP(S) URL validation and batch email-link persistence
spreadsheet_io.py        CSV/TSV parsing, normalization, duplicate checks, export
career_insights.py       Weekly activity and rule-based suggestions
demo.py                  Temporary-only fictional demonstration server
hosted_demo.py           Empty-by-default, authenticated temporary hosted WSGI app
render.yaml              Free Render service configuration; no automatic deploys
examples/                Fictional presentation CSV
templates/index.html     Dashboard and native dialogs
static/style.css         Responsive scarlet design and accessibility styles
static/script.js         Application display, full editing, resources, filters, stats
static/spreadsheet.js    Inline editing, sorting, keyboard workflow, Quick Add
static/management.js     Interview scheduling and deletion confirmations
static/transfer.js       Import preview/mapping and CSV download workflows
static/insights.js       Career insights, chart, browser-local weekly goal
tests/                   Isolated SQLite tests and Node DOM stand-in suites
requirements.txt         Pinned Flask dependency
AGENTS.md                Contributor guidelines
RELEASE_NOTES.md         Suggested v1.0.0 notes and manual release checklist
LICENSE                  Existing MIT license
```

## Install and run

From a local checkout, create and activate a virtual environment.

macOS / Linux:

```sh
python3 -m venv .venv
source .venv/bin/activate
```

Windows PowerShell:

```powershell
py -3 -m venv .venv
.\.venv\Scripts\Activate.ps1
```

Windows Command Prompt alternative: `.venv\Scripts\activate.bat`.
If PowerShell activation is restricted, invoke `.venv\Scripts\python.exe`
directly instead of changing system execution policies.

Then, on either platform:

```sh
python -m pip install -r requirements.txt
python -m flask --app app init-db
python -m flask --app app run --host 127.0.0.1 --port 5000
```

Open **http://127.0.0.1:5000/**. Stop with Ctrl+C. `init-db` creates missing tables
and the `instance` directory; it preserves existing records and does not migrate
old table definitions. Use the upgrade instructions below for an older database.
No existing personal data is required for a fresh installation.

If Python reports `ZoneInfoNotFoundError`, install/configure your platform's IANA
timezone database before running. Some Windows/minimal Python distributions do
not include it. No timezone dependency is added by this project.

### Upgrade an existing database

Stop the application and back up the existing database before running migrations.
These are **manual upgrade instructions**, not commands automatically run by demo
mode. Run from the repository root with the virtual environment activated.

This cross-platform Python command creates a uniquely named SQLite-consistent
backup under ignored `backups/`. Read-only source mode fails if the database is
missing instead of creating an empty personal database:

```sh
python -c "from pathlib import Path; from uuid import uuid4; import sqlite3; Path('backups').mkdir(exist_ok=True); path=Path('backups') / ('tracker-' + uuid4().hex + '.db'); source=sqlite3.connect('file:instance/tracker.db?mode=ro', uri=True); target=sqlite3.connect(path); source.backup(target); target.close(); source.close(); print(path)"
python -m flask --app app migrate-statuses
python -m flask --app app migrate-resources
```

Both migrations are idempotent and safe in either order for the supported legacy
schema. The status migration expands allowed statuses while preserving IDs,
columns, indexes, triggers, interviews, and resources. The resource migration
inspects `PRAGMA table_info(applications)`, adds only missing URL columns, and
creates the email-link table/index. Both check foreign key integrity and roll
back on failure. They do not reset the database. Unknown legacy constraints
cause an explicit failure rather than a guessed destructive migration.

Verify the upgrade, then restart the server:

```sh
python -c "import sqlite3; c=sqlite3.connect('file:instance/tracker.db?mode=ro', uri=True); c.execute('PRAGMA foreign_keys = ON'); assert c.execute('PRAGMA foreign_keys').fetchone()[0] == 1; assert not c.execute('PRAGMA foreign_key_check').fetchall(); c.close(); print('Foreign key integrity OK')"
python -m flask --app app run --host 127.0.0.1 --port 5000
```

Keep the backup private. Do not delete/reset `tracker.db` to resolve a migration
error; review the error and your backup instead. No schema migration is required
specifically for final polish or demo mode.

## Safe demonstration mode

With the virtual environment activated:

```sh
python demo.py
```

Open **http://127.0.0.1:5001/**. A visible banner identifies fictional data.
Every launch creates a fresh temporary `scarlettrack-demo.db` with 24 applications,
12 fictional companies, all six statuses, eight weeks of activity, notes, safe
example.com resources, labeled fictional emails, and past/upcoming interviews.
Dates are relative to generation day. The demo supports normal editing/imports.

The CLI accepts **no database destination** and never opens `instance/tracker.db`.
The generation helper rejects the actual database path, unexpected filenames,
and every existing file (including symlinks/hardlinks), so it cannot overwrite
personal data or append uncontrolled duplicates. Repeated launches start new
isolated datasets. Ctrl+C exits and removes the temporary directory; changes do
not persist. Use normal mode for your own records.

If port 5001 is occupied (for example by another local service), leave that
service alone and use `python demo.py --port 5002`. The server binds only to
loopback, disables debug/reloader, and uses the same temporary isolation.

## Application workflow

**Quick Add** needs company and position only. **Add Application** opens the full
form; applied date defaults to today's local date. Use **Edit** for all fields
and optional resources. PATCH sends changed fields; omitted resources remain
unchanged, blank/null posting or portal URLs clear them, and an email array
replaces all saved email links. An empty array removes them. Failed saves retain
inputs, and repeated submit clicks are blocked while a request is processing.

Search is case-insensitive, partial company/position matching in the frontend;
leading/trailing whitespace is ignored. Status filtering uses the existing API.
Clear Filters resets both. Sorting and active filters survive saves. The table
shows filtered/total counts and distinguishes loading, errors, no matches, and an
empty database. Resource panels and unchanged rows are retained where possible.

Interview dates can be all-day `YYYY-MM-DD` or ISO datetimes. Date-only schedules
remain all-day America/New_York dates; legacy naive times use that timezone.
Offset-aware times represent absolute instants. Timed appointments entered in
the browser use its local timezone and are sent with an explicit UTC offset.
Editing only an interview type preserves its original schedule. Scheduling an
interview never silently changes application status.

To save an email resource, open that message in Gmail, Outlook, or another web
mail client and copy its browser URL, then add a descriptive label. Do not paste
message bodies or credentials. Links require your own mail-provider login and
may stop working; ScarletTrack does not read, authenticate to, or sync email.

## Spreadsheet import and export

1. Download the fictional CSV template from Import, or export a UTF-8 CSV from
   Excel/Google Sheets. Alternatively copy a rectangular selection **including
   its header row**, choose paste mode, and paste tab-separated cells.
2. Select **Read & Preview**. Automatic mappings recognize Company/Employer,
   Position/Role/Job Title, Status, Applied Date, Notes, Job Posting URL, and
   Application Portal URL. Adjust mappings and preview again; a source column
   can map to only one field. Unmapped columns are ignored.
3. Company and position are required. Blank status defaults to Applied; blank
   applied date uses the browser date. Dates accept YYYY-MM-DD or MM/DD/YYYY.
   Common imported aliases such as submitted, OA, and interviewing normalize to
   the corresponding canonical status.
4. Review invalid rows, defaults, and potential duplicates before confirming
   selected valid rows. Limits: **2 MiB UTF-8 text, 1,000 nonblank rows, 100 source
   columns**; individual CSV cells are also subject to Python's parser limit.
5. Duplicates compare whitespace-normalized, casefolded company/position plus
   applied date against existing records and the source. They are skipped by
   default; explicitly opt in to include them. The server revalidates on commit.
   An error rolls back the selected import transaction; preview/cancel writes
   nothing. Importing preserves existing records and refreshes global insights.
6. Export **Current view** for visible filtered rows in their selected sort order,
   or **All applications** for newest-first records. CSV contains seven flat
   fields: company, position, status, applied date, notes, posting URL, portal URL.
   It does **not** include interviews, email-link collections, company websites,
   or database IDs and is not a complete backup.

Exports use UTF-8 BOM, quoted cells, CRLF line endings, and apostrophe-prefixing
for formula-like values to reduce spreadsheet formula injection. That prefix can
remain visible/reimport as text. Keep exports private.

## API reference

All routes are local and unauthenticated. API errors use `{"error":"message"}`
for expected validation, missing records, database failures, and size errors.
Successful DELETE responses have no body. Unknown URLs/methods retain Flask's
default error behavior. API application lists retain newest `applied_date DESC,
id DESC` ordering; frontend sorting does not change that server contract.

| Method | Endpoint | Purpose / success |
| --- | --- | --- |
| GET | `/` | Dashboard HTML, 200 |
| GET | `/health` | `{"status":"ok"}`, 200; process health, not DB readiness |
| GET | `/applications` | `{"applications":[...]}`, 200; optional canonical `?status=Interview` |
| GET | `/applications/<id>` | `{"application":{...}}`, 200 |
| POST | `/applications` | Create/reuse company and create application/resources atomically, 201 + Location |
| PATCH | `/applications/<id>` | Update supplied fields only, 200 |
| DELETE | `/applications/<id>` | Delete plus email cascade, 204; 409 if interviews remain |
| GET | `/applications/<id>/interviews` | `{"interviews":[...]}`, chronologically ordered, 200 |
| POST | `/applications/<id>/interviews` | `{"interview":{...}}`, 201 |
| PATCH | `/applications/<id>/interviews/<interview_id>` | Owned interview partial update, 200 |
| DELETE | `/applications/<id>/interviews/<interview_id>` | Owned interview deletion, 204 |
| GET | `/interviews` | Global joined schedule including company/position, 200 |
| GET | `/statistics` | Total and all six current-status counts, 200 |
| GET | `/insights` | Global activity, percentages, suggestions, 200 |
| POST | `/applications/import/preview` | Parse/map/validate without writing, 200 |
| POST | `/applications/import` | Revalidate and atomically import selected rows, 201 |
| GET | `/applications/import/template` | Fictional CSV template, 200; optional `local_date` |
| POST | `/applications/export` | CSV attachment, 200; optional ordered `application_ids` |

Validation errors are 400; missing application/owned interview is 404; blocked
application deletion is 409; oversized JSON bodies are 413; database failures
are 500 with a generic message. Normal spreadsheet source-size validation
returns 400. The overall request limit allows JSON escaping overhead (12 MiB +
8 KiB); decoded spreadsheet source is still limited to 2 MiB.

### Applications and resources

Example JSON body for `POST /applications`:

```json
{
  "company_name": "Example Robotics (Fictional)",
  "position": "Backend Intern",
  "status": "Assessment",
  "applied_date": "2026-11-30",
  "notes": "Review the fictional assessment instructions",
  "job_posting_url": "https://example.com/jobs/123",
  "application_portal_url": "https://example.com/portal",
  "email_links": [{"label": "Assessment invitation", "url": "https://example.com/mail/123"}]
}
```

Representative response (IDs are illustrative):

```json
{"application":{"id":1,"company_id":1,"company_name":"Example Robotics (Fictional)","position":"Backend Intern","status":"Assessment","applied_date":"2026-11-30","notes":"Review the fictional assessment instructions","job_posting_url":"https://example.com/jobs/123","application_portal_url":"https://example.com/portal","email_links":[{"label":"Assessment invitation","url":"https://example.com/mail/123"}]}}
```

Company, position, status, and date are required on POST. PATCH accepts one or
more supported fields; unknown fields are rejected. Notes are a string or null.
Missing posting/portal URLs return null; missing emails return `[]`. URLs must be
absolute HTTP(S), have a valid hostname, and contain no embedded credentials,
controls, or malformed authority/escaping. Limits: URL 2,048 characters, email
label 120 characters, at most 20 labeled email entries.

Example PATCH body: `{"status":"Interview","job_posting_url":null,"email_links":[]}`.
This clears those resources and preserves an omitted portal URL.

### Interviews and statistics

POST interview body: `{"interview_date":"2026-12-03T15:00:00-05:00","type":"Technical"}`.
PATCH can send either or both fields. Representative response:

```json
{"interview":{"id":1,"application_id":1,"interview_date":"2026-12-03T15:00:00-05:00","type":"Technical","date_only":false,"scheduled_at":"2026-12-03T20:00:00+00:00"}}
```

The GET collection wraps these records in `interviews`; global GET adds
`company_name` and `position`. Date-only interviews return `date_only: true`
and normalized schedule metadata for sorting, while preserving the original date.

`GET /statistics` example:

```json
{"total_applications":3,"by_status":{"Applied":1,"Assessment":1,"Interview":1,"Offer":0,"Rejected":0,"Withdrawn":0}}
```

Legacy stored statuses are normalized in API responses/filtering/counts.
Companies are reused through application operations; there is no separate
company-management API.

### Transfer request formats

Preview body: `{"text":"Company,Position\nExample,Intern\n","format":"csv","local_date":"2026-11-30"}`.
Optional `mapping` maps supported field names to zero-based column indexes or
null. Paste uses `format: "tsv"`. Preview returns `headers`, `mapping`, `summary`
(total/valid/invalid/duplicates/defaulted) and `rows` with logical row numbers,
normalized application, errors, defaults, validity, and duplicate sources.

Commit the same source/date/mapping with `selected_rows: [2]` and optional
`include_duplicates: false`. Example response:
`{"imported":1,"skipped":0,"duplicate_skipped":0,"imported_ids":[2]}`.

Export body: `{"local_date":"2026-11-30","application_ids":[2,1]}`.
Omit `application_ids` for all; `[]` exports headers only. The date selects the
filename; it does not filter applications. `local_date` must be a valid ISO date.

## Career insight rules

`GET /insights?local_date=2026-11-30&time_zone=America%2FNew_York` uses validated
browser date/timezone parameters. Defaults are today in America/New_York; valid
reference years are 0002–9998. Two batch JOIN queries avoid per-application reads.

- Activity counts actual applied dates, Monday–Sunday, over eight weeks with
  zeros included. Future applied dates do not count toward activity.
- Current Interview/Offer percentages divide current status counts by **all
  tracked applications**, including future-dated records. They are not historical
  conversion rates, offer acceptance rates, or lifetime offer counts.
- Attention orders imminent interviews first, then Assessment records (review
  instructions/emails; no invented deadline), then Applied records at least 14
  calendar days old, oldest first. Rejected/Withdrawn interview applications and
  elapsed times are excluded. Interview preparation covers today through seven
  days ahead, using the browser zone for timed appointments and existing all-day
  date semantics. Ties use IDs for deterministic ordering.
- Five suggestions appear initially; Show more expands the list. The existing
  upcoming-interviews list remains separate.
- Weekly target defaults to 10, accepts whole numbers 1–100, and is stored in
  this browser's localStorage only. If storage is blocked it lasts for the session.
  Changing a target never changes database records. Reached/exceeded goals are
  handled without clipping the displayed application count.

Responses include `local_date`, `total_applications`, `applications_this_week`,
`by_status`, `current_interview_percent`, `current_offer_percent`,
`weekly_activity` (eight objects with week_start/week_end/count/current), and
`suggestions` (kind/application_id/company/position plus rule-specific metadata).
Empty databases return zeros and empty suggestions.

Official resource links: [Rutgers Handshake access](https://careers.rutgers.edu/students-and-alumni/onlinetools),
[Career Exploration and Success](https://careers.rutgers.edu/), and
[career fairs](https://careers.rutgers.edu/career-fairs). Handshake authentication
happens externally. ScarletTrack does not fetch or monitor linked sites.

## Testing and quality assurance

With the virtual environment activated:

```sh
python -m unittest discover -s tests -v
node tests/test_dashboard_ui.js
node tests/test_management_ui.js
node tests/test_spreadsheet_ui.js
node tests/test_transfer_ui.js
node tests/test_insights_ui.js
```

All database tests use temporary files; migration tests exercise legacy upgrades,
repeated execution, preservation of IDs/resources/interviews, rollback, and foreign
key integrity. Release tests cover demo isolation and a complete fresh-database
API workflow. Node tests use a **DOM stand-in, not a real browser**. Syntax checks:

```sh
python -m compileall -q app.py database.py resource_links.py spreadsheet_io.py career_insights.py demo.py tests
node --check static/script.js
node --check static/management.js
node --check static/spreadsheet.js
node --check static/transfer.js
node --check static/insights.js
git diff --check
```

See [release notes and manual QA checklist](RELEASE_NOTES.md) for presentation
checks. Validate desktop, laptop, tablet, and mobile in a real browser; automated
logic tests cannot establish visual layout, touch behavior, native-dialog focus,
or screen-reader compatibility.

## Security, privacy, and limitations

- Normal local mode is single-user only: **no authentication, authorization, CSRF protection,
  encryption at rest, cloud backup, or multi-user isolation**. Run on loopback;
  do not expose the Flask development server to a network or put personal data
  on a public deployment. Do not enable debug mode for demonstrations with data.
- SQL data values are parameterized. Dynamic column names come only from field
  allowlists. Transactions keep companies/applications/emails and selected
  imports atomic; foreign keys enforce relationship/deletion rules.
- User content is rendered with safe DOM methods and `textContent`. Resource
  schemes are checked before assigning destinations; external links use
  `target="_blank"` and `rel="noopener noreferrer"`. Links are never fetched by
  the backend. Opening a web link may still disclose access to that provider.
- URLs and notes can contain private tokens or personal information. Save only
  links you trust; anyone who can read the database/export can read its contents.
  Email links do not grant other users access to your mailbox.
- Git ignores instance data, SQLite files/journals, virtual environments, caches,
  `.env` variants, key files, backups, and CSV/TSV exports. Ignore rules do not
  remove files already tracked; review staged files before publishing. Keep any
  deliberately shared fixtures fictional.
- Full lists are loaded without pagination; SQLite is intended for a modest local
  dataset. Company reuse scans existing names. There is no historical status
  log, automatic assessment deadline, email integration, or automatic follow-up.
- Concurrent tabs may show stale data until refreshed. Ambiguous daylight-saving
  times may need explicit offset-aware API input. Manually corrupting date fields
  outside the API is unsupported. IANA timezone data must exist on the host.
- The weekly goal is browser-local and shared by normal/demo tabs on the same
  origin only; ports 5000 and 5001 have separate browser storage.

## Team and future work

A three-person Rutgers Blueprint Fellowship Backend Track project. Before
publishing, fill in verified names/contributions:

| Teammate | Verified contribution |
| --- | --- |
| `[Name]` | `[Confirm responsibilities / PRs]` |
| `[Name]` | `[Confirm responsibilities / PRs]` |
| `[Name]` | `[Confirm responsibilities / PRs]` |

Possible future work: pagination, status history, richer backup/restore, expanded
browser/accessibility tests, and an explicitly designed authentication/deployment
model before any shared use. These are not implemented release features.

## License

[MIT License](LICENSE), copyright © 2026 Sreehari Nair, as recorded in the
existing license. The license text has not been changed.

## Optional hosted presentation on Render

This is a **shared, temporary demonstration**, not a production multi-user
tracker. `hosted_demo.py` uses the existing factory, initializes a fresh database
in the operating system temporary directory once per worker startup, and disables
debug mode. It never opens or copies `instance/tracker.db`. Normal local mode
and `demo.py` are unchanged. Hosted mode starts empty so you can demonstrate
importing data live; set `HOSTED_DEMO_SEED=true` to reuse the fictional 24-record
dataset instead.

### Local hosted-mode check (macOS / Linux / WSL)

From the project root, use a username and a strong unique demonstration password.
The password prompt below avoids putting the password in shell history:

```sh
source .venv/bin/activate
pip install -r requirements.txt
export HOSTED_DEMO_USERNAME=presenter
export HOSTED_DEMO_PASSWORD="$(python -c 'import getpass; print(getpass.getpass("Demo password: "))')"
export HOSTED_DEMO_SEED=false
export PORT=5010
gunicorn --workers 1 --bind 127.0.0.1:$PORT hosted_demo:app
```

Open `http://127.0.0.1:5010/` and enter those credentials in the browser's Basic
Auth prompt. `curl http://127.0.0.1:5010/health` should return `{"status":"ok"}`
without authentication; unauthenticated `/applications` should return 401.
Ctrl+C stops the server. Gunicorn requires a Unix-like environment; use WSL for
this check on Windows. The existing local Flask commands remain available.

### Render configuration (manual deployment only)

Use a **Python Web Service**, the `feature/hosted-demo` branch, and the **Free**
instance plan. `render.yaml` records the same configuration and disables automatic
deploys. This repository change does not create or deploy any service; the branch
must be reviewed and made available in your Git provider before Render can build
it. Do not select a paid plan, disk, or database.

Build command:

```sh
pip install -r requirements.txt
```

Start command:

```sh
gunicorn --workers 1 --bind 0.0.0.0:$PORT hosted_demo:app
```

Health check path: **`/health`**. Render supplies `PORT` automatically and terminates
HTTPS. Share only the HTTPS service URL. These commands follow the official
[Render Flask guide](https://render.com/docs/deploy-flask); the free plan and
configuration fields are documented in the
[Blueprint reference](https://render.com/docs/blueprint-spec).

| Environment variable | Value |
| --- | --- |
| `HOSTED_DEMO_USERNAME` | Required: your chosen nonblank Basic Auth username, without a colon |
| `HOSTED_DEMO_PASSWORD` | Required: a long, unique, random password; set as a secret, never commit it |
| `HOSTED_DEMO_SEED` | Optional: `false` (default, empty database) or `true` (fictional prepopulation) |
| `PORT` | Provided by Render; set to `5010` for the local command above |

With missing/blank credentials, all hosted routes except health fail closed with
503. Invalid credentials return 401. Dashboard, static assets, API routes,
imports, exports, and interviews all require Basic Auth. There are no individual
user accounts: **all authorized visitors share the same temporary database and
can change or delete its contents**. Use a small trusted audience and a strong
password; there is no brute-force rate limiter or user-level authorization.

Mutating requests require the startup-specific `X-CSRF-Token` provided to the
authenticated dashboard. Existing Fetch calls attach it automatically; browsers
also cannot mutate from a different Origin. Curl/API clients must first fetch
`/` with Basic Auth, extract the `hosted-csrf-token` meta value, then include
`X-CSRF-Token` with their write requests. Authentication remains required.
Responses disable caching and framing. If a worker restarts, reload the dashboard
for a new token. Normal local pages have no token and need no additional headers.

**Keep exactly one worker and one instance.** Do not add `--preload`, reload mode,
worker recycling, background workers, or multiple instances. Each new worker gets
its own temporary dataset; restart/redeploy/worker replacement resets the demo.
There is no persistent disk or migration against a personal database. SQLite
relationships, constraints, CRUD, statistics, and insights work as before.

Render free services can spin down after inactivity and can lose local files on
restart, redeployment, or spin-down; cold starts may delay the presentation.
Open the demo shortly before presenting, authenticate, then import after it is
awake. Keep the CSV handy for re-import. See
[Render free-service limitations](https://render.com/docs/free). Do not enter
sensitive information, credentials in notes/URLs, or real personal applications.
Basic Auth credentials can remain cached by the browser; close the private
browser session afterward. There is no application logout flow.

### Presentation import

Upload **`examples/presentation_applications.csv`** using **Import → CSV → Read &
Preview**, review all 12 valid fictional rows, then import the selected rows.
The exact supported headers are Company, Position, Status, Applied Date, Notes,
Job Posting URL, and Application Portal URL. All companies/notes are explicitly
fictional, URLs use example.com, and all six statuses appear. Dates target early
December 2026: on December 3 there are four applications from the week beginning
November 30 and two older Applied records eligible for follow-up suggestions.
Dates are fixed presentation examples, not dynamically adjusted; update fictional
dates if presenting later. The CSV does not create interview records or email
collections; demonstrate those using the existing forms.

The file is the sole deliberate exception to the CSV ignore rule. It is tested
against an empty authenticated hosted database, including preview, import,
statistics/insights, and export. Re-import duplicates are skipped by default.

Run all existing suites plus the hosted tests with
`python -m unittest discover -s tests -v`. The dashboard JavaScript suite also
checks hosted CSRF headers on application writes, shared mutation requests, and
CSV exports. Before presenting, verify the HTTPS login prompt, empty dashboard,
12-row import, one application edit, interview creation/deletion, and global
statistics/insights in an actual browser. No hosted service or URL has been
created or published by this task.
