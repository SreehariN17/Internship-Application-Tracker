# Browser checks

Use fictional demo data only. Check a desktop viewport, a tablet, a narrow phone,
and 200% zoom. Automated JavaScript tests use a DOM stand-in, not a real browser.

- Open public mode in two separate browser profiles/private sessions. Both should
  load immediately with sample data and no login. Edit one; the other stays unchanged.
- Add an application, edit inline with Enter/Tab/Shift+Tab/Escape, change status,
  and update resources in the full dialog. Failed saves should retain inputs.
- Search, filter, sort, expand email links, and toggle Upcoming Interviews.
  Global statistics/insights should not shrink to filtered results.
- Add/edit/delete an interview. Confirm an application cannot be deleted while
  it has interviews. Remove the interview and then delete the application.
- Preview/import fictional CSV or pasted cells, including duplicates and invalid
  rows. Export the current view and all records. The other browser must not see them.
- Use Reset Demo, cancel once, then confirm. Only that browser's dataset should
  return to fictional defaults. Repeat with an unsaved inline edit or a failed save.
- Check weekly goals, 4/6/8-week activity, follow-up/assessment/interview suggestions,
  and the six-status breakdown. Reset should leave the browser-local goal intact.
- Check loading, empty, no-match, network-error, expired-session, and retry behavior.
  Reload after an expired session; it should start a fresh dataset.
- Tab through controls and dialogs; check focus return, Escape, visible outlines,
  labels, status text, and chart text. Test a screen reader if available.
- Make sure long names/URLs wrap sensibly, the page does not overflow horizontally,
  tables scroll intentionally, and dialog actions stay reachable on phones.

Real browser and assistive-technology checks are still needed before claiming
cross-browser/accessibility support. No screenshots are generated or invented
by the automated tests.
