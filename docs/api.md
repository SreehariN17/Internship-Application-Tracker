# API reference

Local routes are unauthenticated. Public demo requests use an isolated visitor
cookie and CSRF protection on writes. API errors use `{"error":"message"}`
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


In public demo mode, all data endpoints use the database selected by the visitor
cookie. Mutations also require the visitor-specific CSRF token from the dashboard
meta element. `POST /demo/reset` replaces only that visitor's dataset.
