# Public portfolio demo on Render

The public entry point is `hosted_demo:app`. It uses the existing Flask factory
and gives each browser an independent, fictional SQLite dataset. No personal
SQLite database is opened, copied, or migrated. The original local Flask and
`demo.py` commands are unchanged.

## Render dashboard

After reviewing and pushing the finished version yourself:

1. Create/update a **Web Service** connected to this repository.
2. Select **main**, **Python 3**, the **Free** plan, and one instance.
3. Build command: `pip install -r requirements.txt`
4. Start command: `gunicorn --workers 1 --bind 0.0.0.0:$PORT hosted_demo:app`
5. Set the health check path to **`/health`**.
6. Set the variables below and deploy manually. `render.yaml` contains the same
   configuration, with automatic deploys disabled.

| Variable | Render value | Purpose |
| --- | --- | --- |
| `HOSTED_DEMO_MODE` | `public` | Explicitly enables login-free, per-visitor mode |
| `DEMO_COOKIE_SECURE` | `true` | Send the session cookie over HTTPS only |
| `DEMO_SESSION_TTL_SECONDS` | `1800` | Idle expiration; allowed range 60–7200 seconds |
| `DEMO_MAX_SESSIONS` | `40` | Concurrent session cap; allowed range 1–100 |
| `PORT` | Supplied by Render | Do not hardcode a port on Render |

No secret key, login credentials, persistent disk, Docker, Postgres, or paid
resource is needed. Remove old `HOSTED_DEMO_USERNAME`, `HOSTED_DEMO_PASSWORD`, and
`HOSTED_DEMO_SEED` variables from the Render dashboard. Public mode ignores them
when explicitly selected. The old private mode is retained for compatibility
with existing deployments/tests, but is not used by this configuration.

Use exactly **one worker and one instance**, without `--preload`, `--reload`, or
worker recycling. Each worker owns an in-memory registry and temporary root;
multiple workers would not share visitor sessions. Debug mode is disabled.

Render fields and behavior are documented in the official
[Flask deployment guide](https://render.com/docs/deploy-flask),
[Blueprint reference](https://render.com/docs/blueprint-spec), and
[free-service limitations](https://render.com/docs/free).

## Local hosted-mode check

Gunicorn needs macOS/Linux or WSL. With your virtual environment active:

```sh
HOSTED_DEMO_MODE=public DEMO_COOKIE_SECURE=false gunicorn --workers 1 --bind 127.0.0.1:5010 hosted_demo:app
```

Visit `http://127.0.0.1:5010/`. The cookie is only non-Secure for this loopback HTTP
test; keep `DEMO_COOKIE_SECURE=true` on Render. Verify `/health` without cookies,
then use two separate browser profiles/private sessions to edit and reset
independently. No login prompt should appear. Upload a fictional CSV, export it,
and check interviews, statistics, insights, and the reset confirmation.

## Session lifecycle and safeguards

- A cryptographically random 256-bit ID selects a server-registered session.
  Cookie values are never used to construct database paths. The cookie is
  HttpOnly, SameSite=Lax, and Secure on Render. It is a temporary capability,
  not a user account; do not share cookies.
- Each new visitor gets the existing 24-application fictional dataset with dates
  relative to startup. All API reads/writes use a request-local database path.
  Tabs with the same cookie share data; other visitors do not.
- Idle sessions expire after 30 minutes by default, with a two-hour absolute
  lifetime. Requests and health checks remove expired files. Active requests
  are protected from cleanup. Normal process exit removes the entire temporary root;
  no background scheduler or persistent database is required.
- At most 40 sessions are retained by default. New sessions are limited to 15 per
  minute across the process; each visitor has a 120-request/minute limit and a
  3-reset/minute limit. Capacity returns 503; throttling returns 429 with
  Retry-After. These bounds reduce casual resource abuse, not a full DDoS defense.
- At an 8 MiB database-file threshold, further data-growing mutations are blocked.
  A single already-accepted request may exceed that threshold (the existing body
  limit is about 12 MiB); this is a write-admission threshold, not a strict disk
  quota. Exports, deletes, and reset remain available. Reset replaces the file
  only after a new fictional dataset has been successfully created.
- Mutations, including reset/import/export, require that visitor's CSRF token.
  The public dashboard supplies it automatically to Fetch calls.
  Cross-origin browser mutations and other visitors' tokens are rejected. An
  expired session cannot write; reload to receive new sample data and a token.
- Parameterized SQL, input/URL validation, transaction rollback, foreign keys,
  safe DOM rendering, and CSV formula protections remain in place. Responses
  disable caching and framing. Browser cookies must be enabled.

The demo is anonymous and disposable, not a place for actual internship records,
credentials, or private links. All features are available within these limits;
there is no account recovery or persistent backup. Reset does not change the
browser-local weekly goal preference.

## Temporary storage and cold starts

Render's free filesystem is ephemeral. Restarting, redeploying, replacing the
worker, or spinning down loses the registry and visitor databases. The browser
may still hold its old cookie; the next page load starts a fresh seeded session.
An in-flight write with an expired cookie fails with 403 instead of writing into
a different dataset. A forced process kill can skip Python cleanup; abandoned
files then remain until the hosting platform clears its ephemeral filesystem.

Free services spin down after 15 minutes without inbound traffic; waking can
take about a minute. Warm the site shortly before sharing it, and expect the
first visitor after inactivity to see Render's loading screen. Do not advertise
permanent storage. The demo may return a temporary busy message when its session
cap is reached rather than evicting another visitor's active work.

Nothing in this repository change deploys a service, creates paid resources,
or publishes a URL. The final Render HTTPS URL should be added to the README and
resume only after you verify it yourself.
