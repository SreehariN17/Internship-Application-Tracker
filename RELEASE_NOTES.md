# Suggested release: ScarletTrack v1.0.0 — Beyond the Spreadsheet

Draft release notes for manual review. No tag, commit, GitHub release, or
publication has been created by this task.

## Release highlights

- Local internship application management with six statuses, company reuse,
  resource links, labeled email links, and relational interview scheduling.
- Spreadsheet-style editing, keyboard shortcuts, Quick Add, sorting, search,
  and status filtering without losing active filters after saves.
- CSV upload/export and bulk paste with mapping, read-only previews, validation,
  duplicate detection, and transactional imports.
- Live global statistics, browser-local weekly goals, weekly activity charts,
  and transparent follow-up, assessment, and interview-preparation suggestions.
- Cohesive scarlet styling with a compact collapsible status breakdown, visible
  keyboard focus, a skip link, larger mobile touch targets, and reduced motion.
- Compact Upcoming Interviews disclosure, initially collapsed, with upcoming count
  and nearest schedule; expanding uses cached data and refreshes retain its state.
- A fictional temporary-only presentation mode: `python demo.py` (port 5001),
  or `python demo.py --port 5002` when 5001 is occupied. Never targets personal DB.

## Final quality fixes

- Protected unsaved interview form values when switching to another interview
  or selecting Add again; users are prompted to save/cancel within the form.
- Bounded overall JSON request bodies and added generic JSON HTTP 413 errors,
  including lengthless WSGI streams that could otherwise accept a truncated JSON
  prefix. Decoded spreadsheet source remains limited to 2 MiB.
- Expanded Git exclusions for personal CSV/TSV exports, backups, SQLite variants,
  environment secrets, and key files. Removed an unused import-preview variable.
- Reorganized installation, supported legacy migrations, API examples, privacy
  limitations, architecture, demo mode, and contributor placeholders in README.

## Verification recorded for this working tree

| Check | Result |
| --- | --- |
| Baseline Python | 114 tests passed |
| Final Python | 124 tests passed; original tests retained, 10 new tests |
| `test_dashboard_ui.js` | Passed |
| `test_management_ui.js` | Passed, including unsaved interview draft regression |
| `test_spreadsheet_ui.js` | Passed |
| `test_transfer_ui.js` | Passed |
| `test_insights_ui.js` | Passed |
| Python compilation / JavaScript syntax | Passed |
| `git diff --check` | Passed |
| Fresh source copy / new DB | CLI init, dashboard, assets, empty APIs passed |
| Demo | 24 applications / 12 companies / 6 interviews; FK integrity passed |
| Demo live HTTP smoke | Dashboard, health, apps, stats, insights, interviews, checked assets: 200 |
| Installed dependencies | `pip check` passed; no new dependencies |
| Supported migrations | Temporary legacy fixtures, repeated migrations, rollback and relationship preservation passed |
| Git/privacy scan | Expected local files ignored; no obvious private-key/token patterns in tracked source |

Python tests exercise a fresh complete API workflow through application create,
basic/resource/status edits, interview create, deletion restriction, import,
export, global statistics/insights, interview deletion, and application deletion
with email cascade. Existing JavaScript suites cover search/filter/sort, inline
keyboard editing, modal behavior, and refreshes.

The fresh-copy check reused installed dependencies; a network-based dependency
reinstallation and installation on Windows/Linux were not performed. The live
smoke test used port 5002 because another service occupied 5001; that service was
left untouched. The temporary demo server was stopped after verification.

**Browser limitation:** no connected browser was available. Node tests use a DOM
stand-in and are not visual, touch, native focus-trapping, or assistive-technology
verification. No screenshots were fabricated. Real browser QA remains below.
A pattern scan is not a comprehensive security audit.

## Manual browser / presentation checklist

Use `python demo.py` and only fictional demo records. Start at 1280×800 and
1440×900, then check 1024×768, 768×1024, 390×844, and 320×640 (or equivalent device
sizes). Check 200% browser zoom as well.

1. **Workspace:** confirm the fictional banner, compact statistics, expandable
   six-status breakdown, upcoming interviews, table, collapsed career insights,
   scarlet branding, and readable text. No horizontal page overflow; the table
   and import preview should scroll intentionally inside their own regions.
2. **Keyboard:** Tab to Skip to applications, then through Quick Add, search,
   filters, sort headers, cells, resources, and actions. Focus must remain visible.
   Open/close dialogs, check focus trapping/return and Escape, and use keyboard
   disclosure controls. Review labels, status text, alerts, and chart counts with
   a screen reader if available. Test reduced-motion mode.
3. **Create/edit:** Quick Add a fictional company/position. Change position inline,
   Enter to save, Tab/Shift+Tab to move, Escape to cancel, Shift+Enter for notes.
   Open full Edit, change status, add/clear posting and portal URLs, add/edit/remove
   email rows. Failed saves must retain inputs; repeated clicks must not duplicate
   writes. Check unsafe URLs and partially completed email rows produce errors.
4. **Search/filter/sort:** combine mixed-case partial search and each status,
   verify counts, no-match feedback, Clear Filters, and sort directions. Edit a
   filtered row and confirm filters persist. Global statistics/insights must not
   shrink to filtered results. Existing resource links must open safely.
5. **Interviews:** schedule a date-only and timed interview, edit only the type,
   and verify timezone/date display and the global upcoming list. Start a draft,
   then click Add/another Edit: preserve the draft with save/cancel guidance.
   Cancel explicit edits. Attempt application deletion with interviews: expect
   clear 409 guidance. Remove interviews, then confirm application deletion.
6. **Transfer:** download template, preview a fictional CSV, change mappings,
   preview again, and inspect defaults/errors/duplicates. Cancel and confirm no
   writes. Import selected rows and verify refreshed table/stats/insights. Paste
   a header plus TSV rows. Export current filtered/sorted view and all applications;
   inspect order and the seven flat columns. Keep exports out of Git.
7. **Insights:** change goal within 1–100, refresh to verify browser-local storage,
   reject invalid values, inspect reached/exceeded states and 4/6/8-week charts.
   Check the current-week label and zero weeks. Applied ≥14 days, Assessment,
   and near-term interviews should produce honest, ordered suggestions. Open a
   filtered-out suggestion without changing filters. Try Show more/less.
8. **Failures/empty:** simulate offline or failed requests in browser developer
   tools, restore connectivity, and Retry insights. Other workspace sections must
   remain usable. Check an empty fresh database using isolated test configuration,
   not by deleting personal records. Verify console has no unexpected errors.
9. **Mobile:** open every modal, import preview, and optional resource section.
   Check long notes/company names/URLs, touch controls, input zoom behavior,
   scrollability, and that dialog actions remain reachable.

## Known limits and release gate

Local single-user software, with no authentication, authorization, CSRF protection,
public hosting setup, encrypted storage, or historical status transitions. Never
expose the Flask development server to a public network. Full lists lack
pagination; CSV export is not a complete database backup. Email links can expire
and remain private to the signed-in provider account. Host IANA timezone data is
required. Ambiguous DST times and manually corrupted database dates need care.

Before publishing, complete the real-browser checklist, replace screenshot and
team-contribution placeholders with verified material, review staged files for
private data, and review the unchanged MIT license. The team should make the
final release decision and create any commit/tag/release themselves.
