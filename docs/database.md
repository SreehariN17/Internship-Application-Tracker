# Local database upgrades

These instructions apply only to a local database you intentionally want to upgrade.
The public demo never runs migrations on personal data.

## Backup and migrate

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
for public demo mode.

