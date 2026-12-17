"""Persistent, local-first submission log and background uploader."""
from contextlib import closing
import json
import os
from pathlib import Path
import re
import sqlite3
from threading import Event, Thread
from urllib.error import HTTPError
from urllib.request import HTTPRedirectHandler, Request, build_opener
from uuid import uuid4

ORIGIN = os.environ.get("EULER_CLOUD_ORIGIN", "").rstrip("/")
CONFIG = Path(os.environ.get("XDG_CONFIG_HOME", Path.home() / ".config")) / "sat-math-tutor" / "cloud.json"
KEY = re.compile(r"[A-Za-z0-9_-]{1,128}")
SOURCES = {"photo-ai", "direct", "math-mock", "mock-result", "manual", "mock-reviewed", "mock-corrected"}


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def transmit(message, token, origin=ORIGIN):
    if not origin:
        raise ValueError("Set EULER_CLOUD_ORIGIN before using cloud sync")
    data = json.dumps(message, ensure_ascii=False, separators=(",", ":")).encode()
    req = Request(origin + "/v1/submissions", data=data, headers={
        "Content-Type": "application/json", "OAI-Sites-Authorization": "Bearer " + token})
    with build_opener(NoRedirect()).open(req, timeout=10) as response:
        receipt = json.loads(response.read(2048))
    if receipt != {"id": message["id"], "device": message["device"]}:
        raise ValueError("The server did not acknowledge this submission.")


class Journal:
    def __init__(self, folder, sender=None):
        folder.mkdir(parents=True, exist_ok=True)
        self.db = folder / "submissions.sqlite3"
        self.wake = Event()
        self.stopping = Event()
        self.problem = ""
        self.sender = sender
        with closing(self.connect()) as db, db:
            db.execute("PRAGMA journal_mode=WAL")
            db.execute("CREATE TABLE IF NOT EXISTS device (singleton INTEGER PRIMARY KEY, id TEXT NOT NULL)")
            db.execute("INSERT OR IGNORE INTO device VALUES(1,?)", (str(uuid4()),))
            self.device = db.execute("SELECT id FROM device WHERE singleton=1").fetchone()[0]
            db.execute("CREATE TABLE IF NOT EXISTS submissions (id TEXT PRIMARY KEY, payload TEXT NOT NULL, synced INTEGER NOT NULL DEFAULT 0)")
        self.thread = None

    def connect(self):
        return sqlite3.connect(self.db, timeout=8)

    def save(self, rows):
        if not isinstance(rows, list) or len(rows) > 100:
            raise ValueError("Expected a batch of up to 100 submissions.")
        with closing(self.connect()) as db, db:
            for row in rows:
                key, record = row["id"], row["record"]
                if (not isinstance(key, str) or not KEY.fullmatch(key) or not isinstance(record, dict)
                    or record.get("source") not in SOURCES or not isinstance(record.get("at"), (int,float))):
                    raise ValueError("Invalid submission.")
                payload = json.dumps(record, ensure_ascii=False, sort_keys=True, separators=(",", ":"), allow_nan=False)
                if len(payload.encode()) > 7000:
                    raise ValueError("Submission is too large.")
                db.execute("INSERT OR IGNORE INTO submissions(id,payload) VALUES(?,?)", (key,payload))
                if db.execute("SELECT payload FROM submissions WHERE id=?", (key,)).fetchone()[0] != payload:
                    raise ValueError("A different answer already uses this submission ID.")
        self.wake.set()

    def history(self):
        with closing(self.connect()) as db:
            return [{"id": key, "record": json.loads(body)} for key,body in db.execute("SELECT id,payload FROM submissions ORDER BY rowid")]

    def status(self):
        with closing(self.connect()) as db:
            total,synced,pending_bytes = db.execute(
                "SELECT COUNT(*),coalesce(SUM(synced),0),coalesce(SUM(CASE WHEN synced=0 THEN length(CAST(payload AS BLOB)) ELSE 0 END),0) FROM submissions"
            ).fetchone()
        metrics={}
        try:
            memory={line.split(":")[0]:int(line.split()[1])*1024 for line in Path("/proc/meminfo").read_text().splitlines()}
            metrics["ramUsed"]=memory["MemTotal"]-memory["MemAvailable"]
            metrics["ramTotal"]=memory["MemTotal"]
            traffic=[line.split(":",1)[1].split() for line in Path("/proc/net/dev").read_text().splitlines()
                     if ":" in line and line.split(":")[0].strip()!="lo"]
            metrics["received"]=sum(int(row[0]) for row in traffic)
            metrics["sent"]=sum(int(row[8]) for row in traffic)
        except (OSError,ValueError,IndexError,KeyError):
            pass
        return dict(pending=total-synced,synced=synced,pendingBytes=pending_bytes,metrics=metrics,configured=CONFIG.is_file() or self.sender is not None, message=self.problem)

    def flush(self, send):
        with closing(self.connect()) as db:
            for key,body in db.execute("SELECT id,payload FROM submissions WHERE synced=0 ORDER BY rowid LIMIT 100").fetchall():
                if self.stopping.is_set():
                    return
                send({"device":self.device, "id":key, "record":json.loads(body)})
                with db:
                    db.execute("UPDATE submissions SET synced=1 WHERE id=?", (key,))

    def start(self):
        self.thread = Thread(target=self.run, daemon=True)
        self.thread.start()

    def run(self):
        delay = 2
        while not self.stopping.is_set():
            self.wake.clear()
            try:
                sender = self.sender
                if sender is None and CONFIG.is_file():
                    token = json.loads(CONFIG.read_text())["token"]
                    sender = lambda message: transmit(message, token)
                if sender:
                    self.flush(sender)
                self.problem = ""
                delay = 2
                self.wake.wait(0.2 if sender and self.status()["pending"] else 20)
            except (OSError, ValueError, KeyError, sqlite3.Error) as error:
                self.problem = ("Cloud access was denied. Check the device credential." if isinstance(error, HTTPError) and error.code in (401,403)
                                else "Waiting for a cloud acknowledgement. Saved answers will retry.")
                self.stopping.wait(delay)
                delay = min(delay*2,60)

    def close(self):
        self.stopping.set()
        self.wake.set()
        if self.thread:
            self.thread.join(timeout=1)
