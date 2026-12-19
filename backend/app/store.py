"""Append-only SQLite revision log. All updates compare expected revision atomically."""
import sqlite3
from contextlib import contextmanager
from pathlib import Path
from .models import AuditEvent

class MissingRun(Exception): pass
class StaleRevision(Exception): pass

class AuditStore:
    def __init__(self, path: Path):
        self.path = path
        path.parent.mkdir(parents=True, exist_ok=True)
        with self._connect() as db:
            db.execute("""CREATE TABLE IF NOT EXISTS audit_events(
                run_id TEXT NOT NULL, revision INTEGER NOT NULL,
                event_json TEXT NOT NULL, PRIMARY KEY(run_id, revision))""")

    @contextmanager
    def _connect(self):
        db = sqlite3.connect(self.path, timeout=5)
        try:
            with db:
                yield db
        finally:
            db.close()

    def history(self, run_id: str) -> list[AuditEvent]:
        with self._connect() as db:
            rows = db.execute("SELECT event_json FROM audit_events WHERE run_id=? ORDER BY revision", (run_id,)).fetchall()
        if not rows:
            raise MissingRun
        return [AuditEvent.model_validate_json(row[0]) for row in rows]

    def latest(self, run_id: str) -> AuditEvent:
        with self._connect() as db:
            row = db.execute("SELECT event_json FROM audit_events WHERE run_id=? ORDER BY revision DESC LIMIT 1", (run_id,)).fetchone()
        if row is None:
            raise MissingRun
        return AuditEvent.model_validate_json(row[0])

    def append(self, event: AuditEvent, expected_revision: int | None) -> None:
        assessment = event.assessment
        with self._connect() as db:
            db.execute("BEGIN IMMEDIATE")
            row = db.execute("SELECT MAX(revision) FROM audit_events WHERE run_id=?", (assessment.run_id,)).fetchone()
            actual = row[0]
            if actual != expected_revision:
                if actual is None:
                    raise MissingRun
                raise StaleRevision
            if assessment.revision != (actual or 0) + 1:
                raise ValueError("non-contiguous revision")
            db.execute("INSERT INTO audit_events VALUES (?, ?, ?)",
                       (assessment.run_id, assessment.revision, event.model_dump_json()))
