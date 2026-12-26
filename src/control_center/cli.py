from __future__ import annotations

import argparse
import json
import sys
import webbrowser
from pathlib import Path

from . import __version__, adapters, config, core, guard, scan, store


def _print_rows(rows: list[tuple]) -> None:
    widths = [max(len(str(c)) for c in col) for col in zip(*rows)]
    for r in rows:
        print("  ".join(str(c).ljust(w) for c, w in zip(r, widths)).rstrip())


def init(a) -> None:
    repos = [str(Path(r).expanduser().resolve()) for r in a.repo]
    for r in repos:
        if not (Path(r) / "agents").is_dir():
            raise config.ConfigError(f"{r} has no agents folder. Point --repo at the folder that contains it.")
    print(f"Settings saved to {config.create(repos, [])}")
    print("Next: cctl doctor")


def doctor(a) -> None:
    cfg = config.load()
    for b in core.bots(cfg):
        print(f"{'ok ' if b['ready'] else 'fix'}  {b['name']}: {b['status']}")
        if b["fix"]:
            print(f"       {b['fix']}")
    for b in cfg.bots.values():
        for k in guard.paid_keys_present(b.adapter):
            print(f"note {k} is set on this computer. Control Center hides it, but {b.name} on its own may bill to it.")
    print("\nTo be sure nothing is billed past your Claude plan, turn off extra usage at claude.ai/settings/usage.\n"
          "I can't check that setting from here.")


def show_scan(a) -> None:
    cfg = config.load()
    agents, items, problems = scan.scan(cfg)
    if a.json:
        print(json.dumps({"agents": [scan.as_dict(x) for x in agents], "problems": problems}, indent=2))
        return
    _print_rows([("AGENT", "BOT", "OPEN", "WORDS", "RUNS")]
                + [(x.name, cfg.bots[x.bot].name, x.queue, f"{x.words:,}", x.runs or "Not stated") for x in agents])
    print(f"\n{len(items)} open items. For what one agent reads: cctl agent NAME")
    print(*problems, sep="\n")


def show_agent(a) -> None:
    d = core.agent_detail(config.load(), a.name)
    if d is None:
        raise ValueError(f'No agent called "{a.name}". Run: cctl scan')
    print(f"{d['name']}\n{d['description']}\nRuns: {d['runs'] or 'Not stated'}")
    category = None
    for r in d["reads"]:
        if r["category"] != category:
            category = r["category"]
            print(f"\n{category}")
        print(f"  {r['name']}" + (f"  ({r['words']:,} words)" if r["words"] else ""))
    if d["missing"]:
        print("\nNamed but not found\n  " + "\n  ".join(d["missing"]))


def health(a) -> None:
    found = core.state(config.load())["findings"]
    labels = {"fix": "FIX ", "look": "LOOK", "save": "SAVE"}
    for f in found:
        print(f"{labels[f['level']]}  {f['title']}\n      {f['detail']}")
    if not found:
        print("Nothing needs you.")


def usage(a) -> None:
    from .adapters.claude import token_history
    rows = token_history()[: a.rows]
    if rows:
        print("Claude Code on this computer")
        _print_rows([("DAY", "PROJECT", "NEW INPUT", "REUSED", "OUTPUT")]
                    + [(r["day"], r["project"], f"{r['input']:,}", f"{r['cached']:,}", f"{r['output']:,}") for r in rows])
    else:
        print("No Claude Code logs on this computer yet.")
    for b in config.load().bots.values():
        for x in adapters.for_bot(b).usage():
            print(f"{b.name}: {x['label']} {x['used_percent']}% used" + (f", resets {x['resets']}" if x["resets"] else ""))


def send(a) -> None:
    text = " ".join(a.text) or sys.stdin.read()
    if a.new:
        store.new_chat(a.bot)
    print(core.send(config.load(), a.bot, text).text)


def routines(a) -> None:
    if a.file:
        cfg = config.load()
        if a.bot not in cfg.bots:
            raise ValueError(f'No bot called "{a.bot}". You have: {", ".join(cfg.bots)}.')
        d = json.loads(Path(a.file).read_text(encoding="utf-8"))
        print(f"Saved {store.save_routines(a.bot, d['data'] if isinstance(d, dict) else d)} routines.")
        return
    rows = store.routines()
    if not rows:
        print("None yet. See “Keep the routine list fresh” in the README.")
        return
    _print_rows([("ROUTINE", "WHEN", "ON", "LAST RUN")]
                + [(r["name"], r["schedule"], "yes" if r["enabled"] else "no", r["last_status"] or "none") for r in rows])
    print(f"\nLast refreshed {min(r['seen'] for r in rows)}")


def log(a) -> None:
    store.log_run(a.agent, a.status, " ".join(a.summary))
    print("Logged.")


def breaks(a) -> None:
    if a.action == "add":
        print(f"Recorded as break {store.report_break(' '.join(a.words))}.")
    elif a.action in ("fix", "reopen"):
        if not a.words or not a.words[0].isdigit():
            raise ValueError(f"Give the break's number, for example: cctl breaks {a.action} 3")
        n = int(a.words[0])
        if a.action == "fix" and not a.words[1:]:
            raise ValueError('Say what fixed it, for example: cctl breaks fix 3 "raised the timeout"')
        ok = store.fix_break(n, " ".join(a.words[1:])) if a.action == "fix" else store.reopen_break(n)
        print("Saved." if ok else f"There is no {'fixed ' if a.action == 'reopen' else ''}break {n}.")
    else:
        for b in store.breaks():
            print(f"{b['id']}. {b['what']} [{b['state']}]" + (f"\n   Fix: {b['fix']}" if b["fix"] else ""))


def serve(a) -> None:
    from .server import make
    config.load()
    s = make(a.port)
    url = f"http://127.0.0.1:{s.server_address[1]}"
    print(f"Control Center is open at {url}\nPress Control-C to stop.")
    if not a.no_open:
        webbrowser.open(url)
    try:
        s.serve_forever()
    except KeyboardInterrupt:
        print()


def mcp(a) -> None:
    try:
        from .mcp import run
        run()
    except ImportError:
        raise ValueError('The MCP server needs one extra package. Run: pip install "control-center[mcp]"') from None


def parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(prog="cctl", description="See, message and audit your AI bots from one place.")
    p.add_argument("--version", action="version", version=__version__)
    sub = p.add_subparsers(dest="command", required=True, metavar="COMMAND")

    def add(name, fn, text):
        s = sub.add_parser(name, help=text, description=text)
        s.set_defaults(fn=fn)
        return s

    s = add("init", init, "Create your settings")
    s.add_argument("--repo", action="append", required=True, help="folder that contains agents/; repeat for more")
    add("doctor", doctor, "Check each bot is installed, signed in and on your plan")
    s = add("scan", show_scan, "List your agents, what runs them and what is waiting")
    s.add_argument("--json", action="store_true")
    s = add("agent", show_agent, "Show what one agent reads")
    s.add_argument("name")
    add("health", health, "List what needs fixing and where tokens could be saved")
    s = add("usage", usage, "Show tokens and plan limits")
    s.add_argument("--rows", type=int, default=15)
    s = add("send", send, "Send a message to a bot, on your plan")
    s.add_argument("bot")
    s.add_argument("text", nargs="*")
    s.add_argument("--new", action="store_true", help="start a new chat")
    s = add("routines", routines, "List scheduled routines, or load them from a file")
    s.add_argument("--file", help="JSON list of routines to load")
    s.add_argument("--bot", default="claude", help="whose routines the file holds")
    s = add("log", log, "Record that an agent ran")
    s.add_argument("agent")
    s.add_argument("status", choices=["ok", "failed", "waiting"])
    s.add_argument("summary", nargs="*")
    s = add("breaks", breaks, "List, add, fix or reopen things that broke")
    s.add_argument("action", nargs="?", choices=["list", "add", "fix", "reopen"], default="list")
    s.add_argument("words", nargs="*")
    s = add("serve", serve, "Open the dashboard")
    s.add_argument("--port", type=int, default=8765)
    s.add_argument("--no-open", action="store_true")
    add("mcp", mcp, "Run the MCP server your bots connect to")
    return p


def main(argv: list[str] | None = None) -> int:
    a = parser().parse_args(argv)
    try:
        a.fn(a)
        return 0
    except BrokenPipeError:
        return 0
    except (config.ConfigError, adapters.SendError, guard.SpendBlocked, ValueError, OSError) as e:
        print(f"cctl: {e}", file=sys.stderr)
        return 1
