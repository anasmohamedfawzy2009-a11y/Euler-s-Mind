"""Loopback-only content and native services for the desktop window."""
from functools import partial
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import mimetypes
import os
from pathlib import Path
from secrets import compare_digest, token_hex
from tempfile import NamedTemporaryFile
from threading import Lock, Thread
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

from camera import capture
from submissions import Journal
from poster_components import FormulaReader, explain, measure_distance, settings

ROOT = Path(__file__).resolve().parent
UI = ROOT / "ui"
ENDPOINT = "https://qbank-api.collegeboard.org/msreportingquestionbank-prod/questionbank/digital/get-question"
MAX_IMAGE = 3 * 1024 * 1024


class Services:
    def __init__(self, cache, journal):
        self.journal = journal
        self.cache = cache
        self.cache.mkdir(parents=True, exist_ok=True)
        self.session = token_hex(32)
        self.reader = None
        self.read_lock = Lock()
        self.camera_lock = Lock()
        options = settings()
        if options.get("unimer_backend") == "pi-int8":
            from unimer_bridge import UniMERBridge
            self.reader = UniMERBridge(options.get("unimer_config") or str(Path.home()/"SAT_OCR/cfg_pi.yaml"), options.get("unimer_rotation", 0))
            Thread(target=self.prewarm_reader, daemon=True).start()
        catalog = json.loads((UI / "official-catalog.json").read_text())
        forms = json.loads((UI / "math-mocks.json").read_text())
        lists = list(catalog.values()) + [module for form in forms for module in form["modules"]]
        self.types = {q["externalId"]: q["type"] for group in lists for q in group}

    def prewarm_reader(self):
        try:
            self.reader.start()
        except Exception as error:
            print("UniMERNet warmup failed:", error, flush=True)

    def question(self, key):
        if key not in self.types:
            raise ValueError("Unknown question.")
        target = self.cache / (key + ".json")
        if target.is_file():
            try:
                saved = target.read_bytes()
                if self.valid(key, json.loads(saved)):
                    return saved
            except (ValueError, OSError):
                pass
        payload = json.dumps({"external_id": key}).encode()
        req = Request(ENDPOINT, data=payload, headers={"Content-Type": "application/json"})
        with urlopen(req, timeout=15) as response:
            body = response.read(4_000_001)
        if len(body) > 4_000_000 or not self.valid(key, json.loads(body)):
            raise RuntimeError("College Board could not provide this question.")
        with NamedTemporaryFile(dir=self.cache, delete=False) as tmp:
            try:
                tmp.write(body)
                tmp.flush()
                os.replace(tmp.name, target)
            finally:
                Path(tmp.name).unlink(missing_ok=True)
        return body

    def valid(self, key, q):
        return (isinstance(q, dict) and q.get("externalid") == key and q.get("type") == self.types[key]
                and q.get("stem") and q.get("rationale") and q.get("correct_answer")
                and (q["type"] != "mcq" or len(q.get("answerOptions") or []) == 4))

    def read_photo(self, data):
        if not self.read_lock.acquire(blocking=False):
            raise RuntimeError("The reader is finishing the previous photo. Try again in a moment.")
        try:
            if self.reader is None:
                config = settings().get("unimer_config")
                if config:
                    self.reader = FormulaReader(config)
                else:
                    from reader import Reader
                    self.reader = Reader()
            return json.dumps(self.reader.read(data)).encode()
        finally:
            self.read_lock.release()


class Handler(BaseHTTPRequestHandler):
    def __init__(self, services, *args):
        self.services = services
        super().__init__(*args)

    def log_message(self, *_):
        pass  # Photos and question requests stay out of access logs.

    @property
    def host(self):
        return "127.0.0.1:" + str(self.server.server_port)

    def reply(self, status, mime, data):
        self.send_response(status)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; connect-src 'self' data: blob:; frame-ancestors 'none'; object-src 'none'; base-uri 'none'")
        self.end_headers()
        try:
            self.wfile.write(data)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def problem(self, code, message):
        self.reply(code, "application/json", json.dumps({"message": message}).encode())

    def do_GET(self):
        if self.headers.get("Host") != self.host:
            return self.problem(403, "Invalid host.")
        route = urlsplit(self.path).path
        path = (UI / route.lstrip("/")).resolve() if route != "/" else UI / "index.html"
        if not path.is_relative_to(UI) or not path.is_file():
            return self.problem(404, "File unavailable.")
        body = path.read_bytes()
        if path.name == "index.html":
            body = body.replace(b"__SESSION__", self.services.session.encode())
        mime = "text/javascript" if path.suffix in (".js", ".mjs") else mimetypes.guess_type(path)[0]
        self.reply(200, mime or "application/octet-stream", body)

    def do_POST(self):
        origin = self.headers.get("Origin")
        if (self.headers.get("Host") != self.host or origin != "http://" + self.host
            or not compare_digest(self.headers.get("X-Tutor-Session", ""), self.services.session)):
            return self.problem(403, "Open this action inside SAT Math Tutor.")
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if size < 0 or size > MAX_IMAGE:
                return self.problem(413, "The photo is too large.")
            if self.path == "/api/save-attempts":
                self.services.journal.save(json.loads(self.rfile.read(size)))
                self.reply(200, "application/json", b'{"saved":true}')
            elif self.path == "/api/history":
                self.reply(200, "application/json", json.dumps(self.services.journal.history()).encode())
            elif self.path == "/api/sync-status":
                self.reply(200, "application/json", json.dumps(self.services.journal.status()).encode())
            elif self.path == "/api/distance":
                with self.services.camera_lock:
                    result = measure_distance()
                self.reply(200, "application/json", json.dumps(result).encode())
            elif self.path == "/api/explain":
                if size>32000:
                    return self.problem(413,"Explanation input too long.")
                self.reply(200, "application/json", json.dumps(explain(json.loads(self.rfile.read(size)))).encode())
            elif self.path == "/api/capture":
                if not self.services.camera_lock.acquire(blocking=False):
                    return self.problem(409, "The camera is already taking a photo.")
                try:
                    self.reply(200, "image/jpeg", capture())
                finally:
                    self.services.camera_lock.release()
            elif self.path == "/api/read":
                self.reply(200, "application/json", self.services.read_photo(self.rfile.read(size)))
            elif self.path == "/api/question":
                if size > 80:
                    return self.problem(400, "Unknown question.")
                self.reply(200, "application/json", self.services.question(self.rfile.read(size).decode()))
            else:
                self.problem(404, "Unknown action.")
        except ValueError as error:
            self.problem(400, str(error))
        except RuntimeError as error:
            self.problem(503, str(error))
        except (ImportError, OSError):
            self.problem(503, "Check your internet connection for new questions. For camera or reader setup, see README.md.")
        except Exception:
            self.problem(500, "This request could not be completed. Retry or take another photo.")


def make_server(cache, port=42871, data=None):
    data = data or Path(os.environ.get("XDG_DATA_HOME", Path.home()/".local/share")) / "sat-math-tutor"
    journal = Journal(data)
    services = Services(cache, journal)
    server = ThreadingHTTPServer(("127.0.0.1", port), partial(Handler, services))
    server.journal = journal
    server.services = services
    journal.start()
    return server
