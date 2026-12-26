from __future__ import annotations

from pathlib import Path

from .. import guard
from .base import Check, CommandAdapter, Reply, SendError, last_json


class GrokAdapter(CommandAdapter):
    program = "grok"
    note = "Talks to Grok through its command-line tool, on your plan. It can't reach the agents inside your Grok Bot app."

    def check(self) -> Check:
        if not self.installed():
            return Check(False, "The Grok command-line tool is not installed.", "Setup steps: https://docs.x.ai/build/overview (needs SuperGrok or X Premium+)")
        if not (Path.home() / ".grok" / "auth.json").exists():
            return Check(False, "Grok is not signed in.", "Run: grok login")
        return Check(True, "Signed in. Uses your Grok plan.")

    def send(self, text: str, session: str = "") -> Reply:
        c = self.check()
        if not c.ok:
            raise guard.SpendBlocked(f"{c.text} {c.fix}")
        # --always-approve is left out on purpose, so Grok can't act without approval.
        args = ["--no-auto-update", "--output-format", "json", "--max-turns", "4"]
        if session:
            args += ["--resume", session]
        p = self.run([*args, "-p", text])
        d = last_json(p.stdout)
        answer = next((d[k] for k in ("result", "text", "response", "output", "content") if isinstance(d.get(k), str)), "")
        if p.returncode or not (answer or p.stdout.strip()):
            raise SendError((p.stderr.strip() or "Grok did not answer.")[:500])
        return Reply(answer or p.stdout.strip(), str(d.get("session_id") or d.get("sessionId") or ""))
