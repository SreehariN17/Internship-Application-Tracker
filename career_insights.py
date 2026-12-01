"""Read-only, rule-based insights. Two batch queries, no schema changes."""
from datetime import date, datetime, timedelta, timezone


def calculate_insights(connection, reference, user_zone, statuses, legacy, serialize_interview, now=None):
    """Calendar activity uses the browser date; timed interviews use real instants."""
    now = now or datetime.now(timezone.utc)
    monday = reference - timedelta(days=reference.weekday())
    starts = [monday - timedelta(weeks=offset) for offset in range(7, -1, -1)]
    weekly = {start: 0 for start in starts}
    counts = dict.fromkeys(statuses, 0)
    applications = connection.execute(
        "SELECT a.id AS application_id, c.name AS company_name, a.position, "
        "a.status, a.applied_date FROM applications a JOIN companies c ON c.id = a.company_id"
    ).fetchall()
    assessments, followups = [], []
    for row in applications:
        item = dict(row)
        status = legacy.get(item.pop("status"), row["status"])
        counts[status] += 1
        applied = date.fromisoformat(item["applied_date"])
        week = applied - timedelta(days=applied.weekday())
        if applied <= reference and week in weekly:
            weekly[week] += 1
        age = (reference - applied).days
        if status == "Assessment":
            assessments.append({**item, "kind": "assessment"})
        elif status == "Applied" and age >= 14:
            followups.append({**item, "kind": "follow_up", "days_since_applying": age})
    preparations = []
    interviews = connection.execute(
        "SELECT i.*, a.status, a.position, c.name AS company_name "
        "FROM interviews i JOIN applications a ON a.id = i.application_id "
        "JOIN companies c ON c.id = a.company_id"
    ).fetchall()
    for row in interviews:
        item = serialize_interview(row)
        status = legacy.get(item.pop("status"), row["status"])
        if status in ("Rejected", "Withdrawn"):
            continue
        instant = datetime.fromisoformat(item["scheduled_at"])
        # Date-only schedules remain all-day dates, as in the existing dashboard.
        scheduled_day = (date.fromisoformat(item["interview_date"]) if item["date_only"]
                         else instant.astimezone(user_zone).date())
        if reference <= scheduled_day <= reference + timedelta(days=7):
            if item["date_only"] or instant >= now:
                preparations.append({**item, "kind": "interview"})
    preparations.sort(key=lambda item: (item["scheduled_at"], item["id"]))
    assessments.sort(key=lambda item: (item["applied_date"], item["application_id"]))
    followups.sort(key=lambda item: (item["applied_date"], item["application_id"]))
    total = len(applications)
    return {
        "local_date": reference.isoformat(), "total_applications": total,
        "applications_this_week": weekly[monday], "by_status": counts,
        "current_interview_percent": round(counts["Interview"] * 100 / total, 1) if total else 0,
        "current_offer_percent": round(counts["Offer"] * 100 / total, 1) if total else 0,
        "weekly_activity": [{"week_start": start.isoformat(),
                             "week_end": (start + timedelta(days=6)).isoformat(),
                             "count": weekly[start], "current": start == monday} for start in starts],
        "suggestions": preparations + assessments + followups,
    }
