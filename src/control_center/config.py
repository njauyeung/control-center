"""Settings. They live in your home folder, never in the repo, so the repo stays safe to share."""
from __future__ import annotations

import os
import tomllib
from dataclasses import dataclass, field
from pathlib import Path

TEMPLATE = '''# Control Center settings. This file stays on your computer.

# Folders that hold your agents. Each needs an agents/<name>/instructions.md layout.
repos = [{repos}]

# Folders your agents also read from, such as a writing-style repo.
context = [{context}]

# The bot that runs an agent when nothing else says so.
default_bot = "duet"

# One block per bot. To add a bot, copy a block and change it.
#   adapter: claude, grok, muse or link
#   home:    where to open it in a browser

[bots.duet]
name = "Duet"
adapter = "link"
home = "https://claude.ai/duet"

[bots.claude]
name = "Claude"
adapter = "claude"
home = "https://claude.ai/code"

[bots.grok-bot]
name = "Grok Bot"
adapter = "grok"
home = "https://grok.com/bot"

[bots.muse]
name = "Muse"
adapter = "muse"
home = "https://muse.ai"
# Muse Code can sign in with a plan or with a paid key, and Control Center can't
# tell which. Set this to true only after `muse usage` shows your plan's allowance.
plan_confirmed = false
'''


def home() -> Path:
    return Path(os.environ.get("CCTL_HOME") or Path.home() / ".control-center")


@dataclass
class Bot:
    id: str
    name: str
    adapter: str = "link"
    home: str = ""
    options: dict = field(default_factory=dict)


@dataclass
class Config:
    repos: list[Path]
    context: list[Path]
    default_bot: str
    bots: dict[str, Bot]


class ConfigError(Exception):
    pass


def path() -> Path:
    return home() / "config.toml"


def _toml_list(items: list[str]) -> str:
    return ", ".join('"' + str(i).replace("\\", "\\\\").replace('"', '\\"') + '"' for i in items)


def create(repos: list[str], context: list[str]) -> Path:
    p = path()
    if p.exists():
        raise ConfigError(f"{p} already exists. Edit it, or delete it and run init again.")
    p.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    p.write_text(TEMPLATE.format(repos=_toml_list(repos), context=_toml_list(context)), encoding="utf-8")
    p.chmod(0o600)
    return p


def load() -> Config:
    p = path()
    if not p.exists():
        raise ConfigError("No settings yet. Run: cctl init --repo /path/to/my-agents")
    try:
        raw = tomllib.loads(p.read_text(encoding="utf-8"))
    except tomllib.TOMLDecodeError as e:
        raise ConfigError(f"{p} has a typo: {e}") from e
    bots = {}
    for bid, b in (raw.get("bots") or {}).items():
        known = {"name", "adapter", "home"}
        bots[bid] = Bot(bid, b.get("name", bid), b.get("adapter", "link"), b.get("home", ""),
                        {k: v for k, v in b.items() if k not in known})
    if not bots:
        raise ConfigError(f"{p} lists no bots.")
    default = raw.get("default_bot") or next(iter(bots))
    if default not in bots:
        raise ConfigError(f'default_bot is "{default}", but there is no [bots.{default}] block.')
    as_paths = lambda key: [Path(x).expanduser() for x in raw.get(key, [])]
    return Config(as_paths("repos"), as_paths("context"), default, bots)
