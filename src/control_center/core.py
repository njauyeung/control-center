"""Everything the command line, the dashboard and the MCP server share."""
from __future__ import annotations

import re
from datetime import date, datetime, timedelta, timezone

from . import adapters, scan, store
from .adapters.claude import token_history
from .config import Config

STALE_DAYS = 7


def _finding(level: str, title: str, detail: str, where: str = "") -> dict:
    return {"level": level, "title": title, "detail": detail, "where": where}


def _names(text: str) -> set[str]:
    return {n.strip() for n in re.findall(r'"([^"]+)"', text)}


def findings(cfg: Config, agents: list, items: list, routines: list[dict], problems: list[str]) -> list[dict]:
    out = [_finding("fix", "A folder could not be read", p) for p in problems]
    known = {r["name"].lower() for r in routines}
    synced = {r["bot"] for r in routines}
    # Duet's routines come back in the same list as Claude's, so either one counts as synced.
    if synced & {"claude", "duet"}:
        synced |= {"claude", "duet"} & set(cfg.bots)
    for r in routines:
        if r["last_status"] and r["last_status"] not in ("succeeded", "ok", "running"):
            out.append(_finding("fix", f"{r['name']} did not finish its last run", f"Its last status was {r['last_status']}.", r["name"]))
        if not r["enabled"]:
            out.append(_finding("look", f"{r['name']} is paused", "Nothing will run until you turn it back on.", r["name"]))
        apps = [a for a in r["apps"].split(", ") if a]
        named = [a for a in apps if re.search(rf"(?<!@)\b{re.escape(a)}\b", r["prompt"], re.I)]
        if len(apps) >= 4 and len(named) < len(apps) / 2:
            out.append(_finding("look", f"{r['name']} can reach {len(apps)} apps",
                                f"Its prompt names {len(named)} of them. Check its instructions, then disconnect any it never uses: {r['apps']}.", r["name"]))
    for a in agents:
        for name in _names(a.runs) if a.bot in synced else ():
            if name.lower() not in known:
                detail = f'Its README row says it runs as "{name}", but no routine has that name.'
                out.append(_finding("look", f"{a.name} is a draft with no schedule yet", detail, a.name) if a.draft
                           else _finding("fix", f"{a.name} has no live schedule", detail, a.name))
        if a.missing:
            out.append(_finding("look", f"{a.name} points to {len(a.missing)} file{'s' * (len(a.missing) > 1)} I can't find",
                                ", ".join(a.missing), a.name))
        if a.words > scan.LONG:
            out.append(_finding("save", f"{a.name} has long instructions",
                                f"{a.words:,} words are read on every run. Moving rarely used parts to their own files saves tokens each time.", a.name))
    cutoff = (date.today() - timedelta(days=STALE_DAYS)).isoformat()
    for a in agents:
        old = [i for i in items if i.agent == a.name and i.added and i.added[:10] < cutoff]
        if old:
            out.append(_finding("look", f"{a.name} has {len(old)} item{'s' * (len(old) > 1)} waiting over a week",
                                f"The oldest is from {min(i.added[:10] for i in old)}.", a.name))
    for b in store.breaks():
        if b["state"] != "fix holding":
            out.append(_finding("fix", b["what"], "The fix didn't hold." if b["came_back"] else "Not fixed yet.", b["agent"] or ""))
    order = {"fix": 0, "look": 1, "save": 2}
    return sorted(out, key=lambda f: order[f["level"]])


def bots(cfg: Config) -> list[dict]:
    rows = []
    for b in cfg.bots.values():
        a = adapters.for_bot(b)
        c = a.check()
        rows.append({"id": b.id, "name": b.name, "home": b.home, "can_send": a.can_send, "ready": c.ok,
                     "status": c.text, "fix": c.fix, "note": a.note, "limits": a.usage()})
    return rows


def state(cfg: Config) -> dict:
    agents, items, problems = scan.scan(cfg)
    routines = store.routines()
    since = (date.today() - timedelta(days=6)).isoformat()
    return {"agents": [scan.as_dict(a) for a in agents], "queue": [scan.as_dict(i) for i in items],
            "routines": routines, "findings": findings(cfg, agents, items, routines, problems),
            "runs": store.runs(), "breaks": store.breaks(),
            "tokens": [t for t in token_history() if t["day"] >= since],
            "bot_names": {b.id: b.name for b in cfg.bots.values()},
            "read_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")}


def send(cfg: Config, bot_id: str, text: str) -> adapters.Reply:
    if bot_id not in cfg.bots:
        raise adapters.SendError(f'No bot called "{bot_id}". You have: {", ".join(cfg.bots)}.')
    if not text.strip():
        raise adapters.SendError("Type a message first.")
    reply = adapters.for_bot(cfg.bots[bot_id]).send(text, store.last_session(bot_id))
    store.add_message(bot_id, "you", text)
    store.add_message(bot_id, "bot", reply.text, reply.session)
    return reply


def agent_detail(cfg: Config, name: str) -> dict | None:
    agents, items, _ = scan.scan(cfg)
    a = next((a for a in agents if a.name == name), None)
    return None if a is None else {**scan.as_dict(a), "open_items": [scan.as_dict(i) for i in items if i.agent == name]}
