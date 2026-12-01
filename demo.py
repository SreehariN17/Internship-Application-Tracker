"""Launch a fictional, disposable ScarletTrack demo: python demo.py."""
import argparse
from datetime import date, datetime, time, timedelta
from pathlib import Path
from tempfile import TemporaryDirectory

from app import INTERVIEW_TIMEZONE, STATUSES, create_app, insert_application
from database import connect_db, init_db


def create_demo_database(destination, today=None):
    """Create a NEW dedicated demo file. Never overwrite any existing destination."""
    destination = Path(destination)
    actual = Path(__file__).resolve().parent / "instance" / "tracker.db"
    if destination.resolve() == actual.resolve() or destination.name != "scarlettrack-demo.db":
        raise ValueError("Use a new file named scarlettrack-demo.db outside the personal database.")
    # Exclusive creation also rejects symlinks, hardlinks, and pre-existing demo files.
    # Repeated launches use new temporary directories instead of resetting records.
    with destination.open("xb"):
        pass
    init_db(destination)
    today = today or date.today()
    ages = [0, 1, 2, 3, 7, 10, 14, 18, 21, 25, 28, 32,
            35, 39, 42, 46, 49, 50, 0, 0, 1, 2, 14, 21]
    companies = ["Campus Robotics", "Garden State Labs", "Scarlet Cloud", "Raritan Analytics",
                 "Maple Software", "Bridgeway Design", "Beacon Systems", "Pine Research",
                 "Riverbank Technology", "Orchard Digital", "Summit Data", "Meadow Engineering"]
    positions = ["Backend Intern", "Software Engineering Intern", "Data Engineering Intern"]
    ids = []
    with connect_db(destination) as connection:
        connection.execute("BEGIN IMMEDIATE")
        for index, age in enumerate(ages):
            ids.append(insert_application(connection, {
                "company_name": companies[index % len(companies)] + " (Fictional)",
                "position": positions[index % len(positions)],
                "status": STATUSES[index % len(STATUSES)],
                "applied_date": (today - timedelta(days=age)).isoformat(),
                "notes": "FICTIONAL DEMO — practice record, not a real opportunity.",
                "job_posting_url": f"https://example.com/jobs/demo-{index + 1}",
                "application_portal_url": f"https://example.com/portal/demo-{index + 1}",
                "email_links": [{"label": "Fictional assessment invitation",
                                 "url": f"https://example.com/emails/demo-{index + 1}"}],
            }))
        for index, days in enumerate([-5, 0, 1, 3, 7, 10]):
            scheduled = datetime.combine(today + timedelta(days=days), time(15), INTERVIEW_TIMEZONE)
            # Keep today's demo interview upcoming even late in the day by using an all-day date.
            value = today.isoformat() if days == 0 else scheduled.isoformat()
            connection.execute(
                "INSERT INTO interviews(application_id, interview_date, type) VALUES (?, ?, ?)",
                (ids[2 + 6 * (index % 4)], value, "Fictional technical interview"),
            )
        if connection.execute("PRAGMA foreign_key_check").fetchall():
            raise ValueError("Demo foreign key check failed.")
    return destination


def main(argv=None):
    parser = argparse.ArgumentParser(description="Launch fictional, temporary ScarletTrack data.")
    parser.add_argument("--port", type=int, default=5001, help="Loopback port (default: 5001)")
    arguments = parser.parse_args(argv)
    if not 1 <= arguments.port <= 65535:
        parser.error("port must be between 1 and 65535")
    # No destination argument is accepted: the presentation cannot target personal data.
    with TemporaryDirectory(prefix="scarlettrack-demo-") as directory:
        database = create_demo_database(Path(directory) / "scarlettrack-demo.db")
        print(f"Fictional demo at http://127.0.0.1:{arguments.port} — data is removed when this process exits.")
        create_app({"DATABASE": str(database), "DEMO_MODE": True}).run(
            host="127.0.0.1", port=arguments.port, debug=False, use_reloader=False)


if __name__ == "__main__":
    main()
