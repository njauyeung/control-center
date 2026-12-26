from __future__ import annotations

import json
from pathlib import Path

from .. import guard
from .base import Check, CommandAdapter, Reply, SendError, last_json


class ClaudeAdapter(CommandAdapter):
    program = "claude"
    note = "Answers here. Counts toward your Claude plan's limits, not API credits."

    def account(self) -> dict:
        return last_json(self.run(["auth", "status", "--json"], timeout=30).stdout)

    def check(self) -> Check:
        if not self.installed():
            return Check(False, "Claude Code is not installed.", "Setup steps: https://code.claude.com/docs/en/setup")
        a = self.account()
        if not a.get("loggedIn"):
            return Check(False, "Claude Code is not signed in.", "Run: claude auth login")
        # When in doubt, refuse: only a named plan counts as proof that messages aren't billed per use.
        plan = a.get("subscriptionType")
        if a.get("apiProvider", "firstParty") != "firstParty" or not (plan or self.bot.options.get("plan_confirmed")):
            return Check(False, f"Claude Code is signed in ({a.get('authMethod')}), but I can't confirm it uses your plan.",
                         "Run: claude auth logout, then claude auth login, and choose your Claude plan")
        return Check(True, f"Signed in with your Claude {plan} plan." if plan else "You confirmed it uses your plan.")

    def send(self, text: str, session: str = "") -> Reply:
        c = self.check()
        if not c.ok:
            raise guard.SpendBlocked(f"{c.text} {c.fix}")
        # Chat only: no tools and no connectors, so a message can't change anything.
        # Never add --bare: it ignores your plan and needs a paid API key.
        args = ["-p", "--output-format", "json", "--tools", "", "--strict-mcp-config", "--disable-slash-commands"]
        if session:
            args += ["--resume", session]
        p = self.run(args, stdin=text)
        d = last_json(p.stdout)
        if p.returncode or d.get("is_error") or "result" not in d:
            raise SendError(str(d.get("result") or p.stderr.strip() or "Claude did not answer.")[:500])
        u = d.get("usage") or {}
        return Reply(str(d["result"]), str(d.get("session_id") or ""),
                     {"input": u.get("input_tokens", 0) + u.get("cache_creation_input_tokens", 0) + u.get("cache_read_input_tokens", 0),
                      "output": u.get("output_tokens", 0)})


def token_history(root: Path | None = None) -> list[dict]:
    """Tokens used by Claude Code on this computer, per day and project.

    Reads the logs Claude Code already keeps. Cloud routines and Duet are not in them.
    """
    root = root or Path.home() / ".claude" / "projects"
    seen: dict[str, tuple] = {}
    for f in root.glob("**/*.jsonl"):
        try:
            lines = f.open(encoding="utf-8", errors="ignore")
        except OSError:
            continue
        with lines:
            for line in lines:
                if '"usage"' not in line:
                    continue
                try:
                    d = json.loads(line)
                    m = d["message"]
                    u = m["usage"]
                    day = d["timestamp"][:10]
                except (ValueError, KeyError, TypeError):
                    continue
                if d.get("type") != "assistant":
                    continue
                fresh = (u.get("input_tokens") or 0) + (u.get("cache_creation_input_tokens") or 0)
                # One answer is logged several times while it is written, so keep the last.
                key = str(m.get("id") or d.get("uuid"))
                seen[key] = (day, Path(d.get("cwd") or f.parent.name).name, fresh,
                             u.get("cache_read_input_tokens") or 0, u.get("output_tokens") or 0)
    totals: dict[tuple, list[int]] = {}
    for day, project, fresh, cached, out in seen.values():
        t = totals.setdefault((day, project), [0, 0, 0])
        t[0] += fresh
        t[1] += cached
        t[2] += out
    return [{"day": k[0], "project": k[1], "input": v[0], "cached": v[1], "output": v[2]}
            for k, v in sorted(totals.items(), reverse=True)]
