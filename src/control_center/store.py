"""What Control Center remembers, in one SQLite file in your home folder."""
from __future__ import annotations

import re
import sqlite3
from contextlib import closing
from datetime import datetime, timezone

from .config import home

SCHEMA = """
create table if not exists routines(
  id text primary key, bot text not null, name text not null, schedule text, enabled integer not null,
  next_run text, last_run text, last_status text, apps text, prompt text, seen text not null);
create table if not exists runs(
  id integer primary key, at text not null, agent text not null, status text not null, summary text);
create table if not exists breaks(
  id integer primary key, opened text not null, agent text, what text not null,
  fix text, fixed text, came_back text);
create table if not exists messages(
  id integer primary key, at text not null, bot text not null, who text not null, text text not null, session text);
"""
DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]


def now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _connect() -> sqlite3.Connection:
    home().mkdir(parents=True, exist_ok=True, mode=0o700)
    p = home() / "control-center.db"
    db = sqlite3.connect(p, timeout=10)
    p.chmod(0o600)
    db.row_factory = sqlite3.Row
    db.executescript(SCHEMA)
    return db


def _all(sql: str, *args) -> list[dict]:
    with closing(_connect()) as db:
        return [dict(r) for r in db.execute(sql, args)]


def _do(sql: str, *args) -> sqlite3.Cursor:
    with closing(_connect()) as db, db:
        return db.execute(sql, args)


# Routines -------------------------------------------------------------------

def plain_schedule(cron: str) -> str:
    """'CRON_TZ=America/Toronto 47 6 * * 2-6' -> 'Tue-Sat 6:47 AM Toronto'. Anything unusual stays as it is."""
    m = re.fullmatch(r"(?:CRON_TZ=(\S+)\s+)?(\d+) (\d+(?:,\d+)*) (\*|\d+) \* (\*|\d(?:[-,]\d)*)", (cron or "").strip())
    if not m:
        return cron or ""
    zone, minute, hours, date, days = m.groups()
    at = ", ".join(f"{(int(h) % 12) or 12}:{int(minute):02d} {'AM' if int(h) < 12 else 'PM'}" for h in hours.split(","))
    when = "Daily" if days == "*" else re.sub(r"\d", lambda d: DAYS[int(d[0]) % 7], days)
    if date != "*":
        when = f"Monthly on day {date}"
    return f"{when} {at} {zone.split('/')[-1].replace('_', ' ') if zone else 'UTC'}"


def _routine(bot: str, r: dict) -> tuple:
    """Accepts Claude's own scheduled-task records or a simple hand-written list."""
    derived, last = r.get("derived_state") or {}, r.get("last_run") or {}
    if not isinstance(last, dict):
        last = {"fired_at": last}
    apps = r.get("apps") or [c.get("name", "") for c in r.get("mcp_connections") or []]
    status = str(r.get("last_status") or last.get("status") or "").replace("ROUTINE_RUN_STATUS_", "").lower()
    if not r.get("name"):
        raise ValueError("Every routine needs a name.")
    return (str(r.get("id") or f"{bot}:{r['name']}"), bot, r["name"],
            plain_schedule(r.get("cron_expression") or r.get("schedule") or ""), int(bool(r.get("enabled", True))),
            r.get("next_run_at") or r.get("next_run") or "", r.get("last_fired_at") or last.get("fired_at") or "",
            status, ", ".join(sorted(a.replace("_", " ") for a in apps if a)),
            str(r.get("prompt") or derived.get("prompt") or "")[:4000], now())


def save_routines(bot: str, routines: list[dict]) -> int:
    """Replace everything known about one bot's routines."""
    # Claude lists Duet's routines with its own. Duet's are the ones tied to a channel.
    owner = lambda r: r.get("bot") or ("duet" if bot == "claude" and r.get("hearth_channel_id") else bot)
    rows = [_routine(owner(r), r) for r in routines]
    with closing(_connect()) as db, db:
        db.executemany("delete from routines where bot = ?", [(b,) for b in {bot, *(r[1] for r in rows)}])
        db.executemany("insert or replace into routines values(?,?,?,?,?,?,?,?,?,?,?)", rows)
    return len(rows)


def routines() -> list[dict]:
    return _all("select * from routines order by enabled desc, name")


# Runs and breaks ------------------------------------------------------------

def log_run(agent: str, status: str, summary: str = "") -> None:
    if status not in ("ok", "failed", "waiting"):
        raise ValueError("Status must be ok, failed or waiting.")
    _do("insert into runs(at, agent, status, summary) values(?,?,?,?)", now(), agent, status, summary)


def runs(limit: int = 100) -> list[dict]:
    return _all("select * from runs order by id desc limit ?", limit)


def report_break(what: str, agent: str = "") -> int:
    return _do("insert into breaks(opened, agent, what) values(?,?,?)", now(), agent, what).lastrowid


def fix_break(break_id: int, fix: str) -> bool:
    return _do("update breaks set fix = ?, fixed = ?, came_back = null where id = ?", fix, now(), break_id).rowcount > 0


def reopen_break(break_id: int) -> bool:
    return _do("update breaks set came_back = ? where id = ? and fixed is not null", now(), break_id).rowcount > 0


def breaks() -> list[dict]:
    rows = _all("select * from breaks order by id desc")
    for r in rows:
        r["state"] = "came back" if r["came_back"] else "fix holding" if r["fixed"] else "open"
    return rows


# Chat -----------------------------------------------------------------------

def add_message(bot: str, who: str, text: str, session: str = "") -> None:
    _do("insert into messages(at, bot, who, text, session) values(?,?,?,?,?)", now(), bot, who, text, session)


def messages(bot: str, limit: int = 200) -> list[dict]:
    return _all("select * from (select * from messages where bot = ? order by id desc limit ?) order by id", bot, limit)


def last_session(bot: str) -> str:
    rows = _all("select who, session from messages where bot = ? and who in ('bot', 'new') order by id desc limit 1", bot)
    return rows[0]["session"] if rows and rows[0]["who"] == "bot" else ""


def new_chat(bot: str) -> None:
    add_message(bot, "new", "")
