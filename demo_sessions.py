"""Bounded, in-memory registry of temporary portfolio-demo databases."""
from collections import deque
from dataclasses import dataclass, field
import os
from pathlib import Path
import secrets
import shutil
from tempfile import TemporaryDirectory
import threading
import time

from demo import create_demo_database


class DemoLimit(Exception):
    def __init__(self, message, status=429):
        super().__init__(message)
        self.status = status


@dataclass
class DemoSession:
    identifier: str
    database: Path
    csrf_token: str
    created: float
    last_seen: float
    requests: deque = field(default_factory=deque)
    resets: deque = field(default_factory=deque)
    lock: object = field(default_factory=threading.RLock)
    active: int = 0


class DemoSessions:
    """Cookie values only look up registered IDs; they never become file paths."""
    request_limit = 120
    creation_limit = 15
    reset_limit = 3
    database_limit = 8 * 1024 * 1024
    absolute_lifetime = 2 * 60 * 60

    def __init__(self, root, idle_seconds=1800, max_sessions=40):
        self.root = Path(root)
        self.idle_seconds = idle_seconds
        self.max_sessions = max_sessions
        self.sessions = {}
        self.creations = deque()
        self.lock = threading.RLock()
        self.clock = time.monotonic

    @staticmethod
    def trim(events, now):
        while events and now - events[0] >= 60:
            events.popleft()

    def cleanup(self):
        with self.lock:
            now = self.clock()
            for identifier, visitor in list(self.sessions.items()):
                expired = (now - visitor.last_seen >= self.idle_seconds or
                           now - visitor.created >= self.absolute_lifetime)
                if expired and not visitor.active:
                    shutil.rmtree(visitor.database.parent)
                    del self.sessions[identifier]
            self.trim(self.creations, now)

    def acquire(self, identifier, allow_new):
        with self.lock:
            self.cleanup()
            now = self.clock()
            # IDs are opaque capabilities. Unrecognized/forged cookies get no access.
            visitor = self.sessions.get(identifier)
            if visitor is None:
                if not allow_new:
                    raise DemoLimit("Demo session expired. Reload the dashboard to start again.", 403)
                if len(self.sessions) >= self.max_sessions:
                    raise DemoLimit("The demo is busy. Please try again shortly.", 503)
                if len(self.creations) >= self.creation_limit:
                    raise DemoLimit("Too many new demo sessions. Please try again in a minute.")
                self.creations.append(now)
                identifier = secrets.token_urlsafe(32)
                directory = self.root / identifier  # Generated here, never from a cookie.
                directory.mkdir()
                database = directory / "scarlettrack-demo.db"
                try:
                    create_demo_database(database)
                except Exception:
                    shutil.rmtree(directory)
                    raise
                visitor = DemoSession(identifier, database, secrets.token_urlsafe(32), now, now)
                self.sessions[identifier] = visitor
            self.trim(visitor.requests, now)
            if len(visitor.requests) >= self.request_limit:
                raise DemoLimit("Demo request limit reached. Please try again in a minute.")
            visitor.requests.append(now)
            visitor.last_seen = now
            visitor.active += 1
        # Serialize requests within one visitor without using global app.config.
        visitor.lock.acquire()
        return visitor

    def release(self, visitor):
        visitor.lock.release()
        with self.lock:
            visitor.active -= 1
            visitor.last_seen = self.clock()

    def reset(self, visitor):
        now = self.clock()
        self.trim(visitor.resets, now)
        if len(visitor.resets) >= self.reset_limit:
            raise DemoLimit("Demo reset limit reached. Please try again in a minute.")
        visitor.resets.append(now)
        # Seed completely before replacing the old file. Failed seeds keep edits intact.
        with TemporaryDirectory(dir=visitor.database.parent, prefix="reset-") as directory:
            replacement = create_demo_database(Path(directory) / "scarlettrack-demo.db")
            os.replace(replacement, visitor.database)
