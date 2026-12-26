from __future__ import annotations

from .. import guard
from .base import Check, CommandAdapter, Reply, SendError, last_json


class MuseAdapter(CommandAdapter):
    program = "muse"
    note = "Talks to Muse Code, on its own plan. It can't reach the Muse app."

    def check(self) -> Check:
        if not self.installed():
            return Check(False, "Muse Code is not installed.", "Only add it if you already pay for a Muse Code plan. It is billed separately from the Muse app")
        if not self.bot.options.get("plan_confirmed"):
            return Check(False, "Muse Code is installed, but I can't tell whether it bills a plan or a paid key.",
                         "Run: muse usage. If it shows your plan's allowance, set plan_confirmed = true in your settings")
        return Check(True, "You confirmed it uses your plan.")

    def send(self, text: str, session: str = "") -> Reply:
        c = self.check()
        if not c.ok:
            raise guard.SpendBlocked(f"{c.text} {c.fix}")
        args = ["exec", "--max-model-steps", "4"]
        if session:
            args += ["--session-id", session]
        p = self.run([*args, text])
        if p.returncode or not p.stdout.strip():
            raise SendError((p.stderr.strip() or "Muse did not answer.")[:500])
        return Reply(p.stdout.strip())

    def usage(self) -> list[dict]:
        if not self.installed():
            return []
        try:
            return limits(last_json(self.run(["usage", "--json"], timeout=30).stdout))
        except SendError:
            return []


def limits(d: dict, label: str = "") -> list[dict]:
    """Find anything shaped like a limit, so a renamed field doesn't break the page."""
    used = next((d[k] for k in ("used_percent", "usedPercent", "percent_used", "utilization") if isinstance(d.get(k), (int, float))), None)
    if used is None:
        left = next((d[k] for k in ("remaining_percent", "remainingPercent", "percent_remaining") if isinstance(d.get(k), (int, float))), None)
        used = None if left is None else 100 - left
    if used is not None:
        reset = next((str(d[k]) for k in ("resets_at", "resetsAt", "reset_at", "resetAt") if d.get(k)), "")
        return [{"label": label or "Limit", "used_percent": round(used, 1), "resets": reset}]
    return [row for k, v in d.items() if isinstance(v, dict) for row in limits(v, k.replace("_", " ").capitalize())]
