"""The dashboard. It runs on your computer and only your computer can reach it."""
from __future__ import annotations

import json
import secrets
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from . import core, store
from .adapters import SendError
from .config import ConfigError, load
from .guard import SpendBlocked

PAGE = Path(__file__).parent / "web" / "index.html"
MAX_BODY = 200_000


def make(port: int) -> ThreadingHTTPServer:
    token = secrets.token_urlsafe(32)

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def reply(self, code: int, body, kind: str = "application/json") -> None:
            data = body.encode() if isinstance(body, str) else json.dumps(body).encode()
            self.send_response(code)
            self.send_header("Content-Type", f"{kind}; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Frame-Options", "DENY")
            self.send_header("Referrer-Policy", "no-referrer")
            self.send_header("Content-Security-Policy",
                             "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'none'")
            self.end_headers()
            self.wfile.write(data)

        def allowed(self, needs_token: bool = True) -> bool:
            # A website you visit must not be able to read this page or send messages through it.
            real = self.server.server_address[1]
            if self.headers.get("Host") not in (f"127.0.0.1:{real}", f"localhost:{real}"):
                return False
            return not needs_token or secrets.compare_digest(self.headers.get("X-Control-Center", ""), token)

        def handle_api(self, work) -> None:
            if not self.allowed():
                return self.reply(403, {"error": "Reload the page. This tab belongs to an earlier session."})
            try:
                self.reply(200, work())
            except (SendError, SpendBlocked, ConfigError, ValueError) as e:
                self.reply(400, {"error": str(e)})

        def do_GET(self):
            url = urlparse(self.path)
            if url.path == "/":
                if not self.allowed(needs_token=False):
                    return self.reply(403, {"error": "Not allowed."})
                return self.reply(200, PAGE.read_text(encoding="utf-8").replace("__TOKEN__", token), "text/html")
            routes = {"/api/state": lambda: core.state(load()), "/api/bots": lambda: core.bots(load()),
                      "/api/messages": lambda: store.messages(parse_qs(url.query).get("bot", [""])[0])}
            if url.path in routes:
                return self.handle_api(routes[url.path])
            self.reply(404, {"error": "Not found."})

        def do_POST(self):
            size = int(self.headers.get("Content-Length") or 0)
            if size > MAX_BODY:
                return self.reply(413, {"error": "That message is too long."})
            raw = self.rfile.read(size)

            def work():
                d = json.loads(raw or b"{}")
                if self.path == "/api/send":
                    return {"text": core.send(load(), d.get("bot", ""), d.get("text", "")).text}
                if self.path == "/api/new-chat":
                    store.new_chat(d.get("bot", ""))
                elif self.path == "/api/break":
                    if not str(d.get("what", "")).strip():
                        raise ValueError("Say what broke first.")
                    store.report_break(d["what"].strip(), d.get("agent", ""))
                elif self.path == "/api/fix":
                    if not str(d.get("fix", "")).strip():
                        raise ValueError("Say what fixed it first.")
                    store.fix_break(int(d["id"]), d["fix"].strip())
                elif self.path == "/api/reopen":
                    store.reopen_break(int(d["id"]))
                else:
                    raise ValueError("Unknown action.")
                return {"ok": True}

            self.handle_api(work)

    return ThreadingHTTPServer(("127.0.0.1", port), Handler)
