# ScarletTrack

ScarletTrack is an internship application tracker I built with two teammates
through the **Rutgers Blueprint Fellowship Backend Track**. We wanted to practice
backend development on a problem we were dealing with ourselves: keeping track
of applications, interviews, job postings, and important emails across several
spreadsheets and browser tabs.

The project uses Python, Flask, SQLite, HTML, CSS, and vanilla JavaScript.
Gunicorn serves the hosted demo. There is no frontend framework or build step.

## What it does

- Add and edit applications with six statuses: Applied, Assessment, Interview,
  Offer, Rejected, and Withdrawn.
- Edit directly in the table, use keyboard shortcuts and Quick Add, search by
  company or position, filter by status, and sort columns.
- Save job postings, application portals, and labeled email web links.
- Schedule, edit, and delete interviews, with a compact upcoming-interviews view.
- Import CSV files or paste spreadsheet cells, preview mappings and duplicates,
  and export the current view or all applications.
- Show application statistics, weekly goals and activity, and rule-based
  follow-up, assessment, and interview-preparation suggestions.

Spreadsheets can support similar workflows with formulas and scripts. Our goal
was to put them together in an application with consistent validation and linked
records, while learning REST APIs, SQL JOINs, transactions, and Git collaboration.

## How it is organized

Flask routes live in `app.py`. `database.py` handles connections and migrations,
and `schema.sql` defines companies, applications, interviews, and email links.
One company has many applications; each application can have interviews and
resource links. Foreign keys protect those relationships.

The browser uses Fetch to call the API. Small JavaScript files handle application
editing, spreadsheet controls, interviews, imports, and insights. Public demo
requests select a visitor's database through Flask's request context rather than
changing shared application configuration.

More detail: [API and insight rules](docs/api.md),
[database upgrades](docs/database.md), and [Render setup](docs/deployment.md).

## Run locally

Use Python 3.11+ with IANA timezone data available on your system.

```sh
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python -m flask --app app init-db
python -m flask --app app run --host 127.0.0.1 --port 5000
```

On Windows, use `py -3 -m venv .venv`, then
`.venv\Scripts\activate.bat` in Command Prompt or
`.\.venv\Scripts\Activate.ps1` in PowerShell.

Open `http://127.0.0.1:5000/`. Local records stay in `instance/tracker.db`.
Local mode has no login, so keep it on your own machine. Initialization creates
missing tables without deleting records; for an older database, back up and use
the [migration instructions](docs/database.md).

## Try sample data

For a disposable local demo:

```sh
python demo.py
```

Open `http://127.0.0.1:5001/`. This uses a separate temporary database with
fictional applications and interviews. Use `--port 5002` if 5001 is occupied.
It never opens your personal database, and its changes disappear when it exits.

For the public portfolio mode on macOS, Linux, or WSL:

```sh
HOSTED_DEMO_MODE=public DEMO_COOKIE_SECURE=false gunicorn --workers 1 --bind 127.0.0.1:5010 hosted_demo:app
```

Open `http://127.0.0.1:5010/`. No login is needed. Each browser session starts with
its own fictional sample data. **Reset Demo** restores only that session's data.
Separate browser profiles/private windows let you check isolation. Tabs sharing
the same cookie share a dataset; clearing cookies starts a new one.

Changes are temporary. Please do not enter personal information. Sessions expire
after inactivity or a server restart, and usage limits keep the free demo small.
The weekly goal preference is stored separately in browser localStorage.

[Render deployment instructions](docs/deployment.md) include exact settings,
environment variables, session limits, and cold-start behavior. No deployment URL
is listed here until the finished demo has been deployed and verified.

## Tests

With the virtual environment active:

```sh
python -m unittest discover -s tests -v
node tests/test_dashboard_ui.js
node tests/test_management_ui.js
node tests/test_spreadsheet_ui.js
node tests/test_transfer_ui.js
node tests/test_insights_ui.js
git diff --check
```

Python tests use temporary databases, including migration, rollback, public
session isolation, reset, and cleanup checks. JavaScript tests use a DOM stand-in;
they do not replace [manual browser checks](docs/manual-testing.md).

## Team and next steps

This was a three-person fellowship project. Working with two teammates gave me
practice keeping application management, interview tracking, and statistics
working together as the project grew.

Future improvements include pagination for larger trackers, status history,
better backup/restore tools, and more browser and accessibility testing. Any
real shared-user version would also need a separate authentication and deployment
design; the public portfolio demo is only for disposable sample data.

[MIT License](LICENSE).
