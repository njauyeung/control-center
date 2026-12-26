from __future__ import annotations

import json
import shutil
import subprocess
from dataclasses import dataclass, field

from .. import guard
from ..config import Bot, home


class SendError(Exception):
    """A message could not be sent. The text is safe to show to the person."""


@dataclass
class Check:
    ok: bool
    text: str
    fix: str = ""


@dataclass
class Reply:
    text: str
    session: str = ""
    tokens: dict = field(default_factory=dict)


class Adapter:
    """What every bot can do. The base version can only be opened in a browser."""

    can_send = False
    note = "Copy your message, then open it in the browser."

    def __init__(self, bot: Bot):
        self.bot = bot

    def check(self) -> Check:
        return Check(True, "Opens in the browser. It can't be messaged from here.")

    def send(self, text: str, session: str = "") -> Reply:
        raise SendError(f"{self.bot.name} has no command-line tool to send through. Open {self.bot.home or 'its app'}.")

    def usage(self) -> list[dict]:
        """Plan limits, as rows of {label, used_percent, resets}. Empty when unknown."""
        return []


class CommandAdapter(Adapter):
    """A bot reached through its vendor's own signed-in command-line tool."""

    can_send = True
    program = ""
    timeout = 300

    def installed(self) -> bool:
        return shutil.which(self.program) is not None

    def run(self, args: list[str], stdin: str | None = None, timeout: int | None = None) -> subprocess.CompletedProcess:
        # An empty folder of its own, so no project's files, hooks or settings are picked up.
        cwd = home() / "chat"
        cwd.mkdir(parents=True, exist_ok=True, mode=0o700)
        try:
            return subprocess.run([self.program, *args], input=stdin or "", capture_output=True, text=True,
                                  cwd=cwd, env=guard.clean_env(self.bot.adapter), timeout=timeout or self.timeout)
        except FileNotFoundError:
            raise SendError(f"{self.program} is not installed. Run: cctl doctor") from None
        except subprocess.TimeoutExpired:
            raise SendError(f"{self.bot.name} took longer than {timeout or self.timeout} seconds, so I stopped waiting.") from None


def last_json(text: str) -> dict:
    """The last JSON object in some output, whether it is one object or one per line."""
    try:
        d = json.loads(text)
        return d if isinstance(d, dict) else {}
    except ValueError:
        pass
    for line in reversed(text.splitlines()):
        try:
            d = json.loads(line)
        except ValueError:
            continue
        if isinstance(d, dict):
            return d
    return {}
