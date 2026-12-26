"""Run with: python -m unittest. No bot is contacted and nothing is spent."""
import json
import os
import stat
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from pathlib import Path
from unittest import mock

from control_center import adapters, cli, config, core, guard, scan, server, store
from control_center.adapters.base import last_json
from control_center.adapters.claude import token_history
from control_center.adapters.muse import limits

FAKE_CLAUDE = """#!/usr/bin/env python3
import json, os, sys
a = sys.argv[1:]
if a[:2] == ["auth", "status"]:
    print(os.environ["FAKE_AUTH"]); sys.exit()
json.dump({"args": a, "keys": [k for k in os.environ if k.startswith("ANTHROPIC")], "cwd": os.getcwd()}, open(os.environ["FAKE_LOG"], "w"))
print(json.dumps({"result": "echo " + sys.stdin.read(), "session_id": "s1", "usage": {"input_tokens": 1, "output_tokens": 2}}))
"""
PLAN = json.dumps({"loggedIn": True, "authMethod": "claude.ai", "subscriptionType": "max", "apiProvider": "firstParty"})
KEYED = json.dumps({"loggedIn": True, "authMethod": "api_key", "apiProvider": "firstParty"})


class Case(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.tmp = Path(tmp.name)
        self.repo = self.tmp / "my-agents"
        a = self.repo / "agents" / "comments"
        for d in ("hooks", "data/queue"):
            (a / d).mkdir(parents=True)
        (self.repo / "README.md").write_text(
            "| Folder | Channel | What it does | Runs |\n|---|---|---|---|\n"
            '| [`agents/comments/`](x) | comments (Grok Bot) | Drafts comments | Routine "Daily comments", 7 AM |\n')
        (a / "instructions.md").write_text(
            "---\nname: comments\nstatus: live\n---\nRead `hooks/hooks.md` and `tools/gone.py`. Uses Attio and "
            "`github.com/me/my-voice`.")
        (a / "hooks" / "hooks.md").write_text("Ask first.")
        (a / "data" / "queue" / "1.json").write_text(json.dumps({"id": "1", "title": "Reply", "rag": "red", "added": "2020-01-01", "draft": None}))
        (a / "data" / "queue" / "bad.json").write_text("{")
        bin_ = self.tmp / "bin"
        bin_.mkdir()
        (bin_ / "claude").write_text(FAKE_CLAUDE)
        (bin_ / "claude").chmod(0o755)
        env = {"CCTL_HOME": str(self.tmp / "home"), "PATH": f"{bin_}:{os.environ['PATH']}", "HOME": str(self.tmp),
               "FAKE_AUTH": PLAN, "FAKE_LOG": str(self.tmp / "log"), "ANTHROPIC_API_KEY": "paid"}
        p = mock.patch.dict(os.environ, env)
        p.start()
        self.addCleanup(p.stop)
        config.create([str(self.repo)], [])
        self.cfg = config.load()


class Spend(Case):
    def test_paid_key_is_hidden_and_chat_continues(self):
        core.send(self.cfg, "claude", "hi")
        self.assertEqual(core.send(self.cfg, "claude", "again").text, "echo again")
        log = json.loads((self.tmp / "log").read_text())
        self.assertEqual(log["keys"], [])
        self.assertNotIn("--bare", log["args"])
        self.assertEqual(log["args"][log["args"].index("--resume") + 1], "s1")
        self.assertTrue(log["cwd"].endswith("home/chat"))

    def test_new_chat_forgets_the_session(self):
        core.send(self.cfg, "claude", "hi")
        store.new_chat("claude")
        self.assertEqual(store.last_session("claude"), "")

    def test_refuses_when_no_plan_is_confirmed(self):
        with mock.patch.dict(os.environ, {"FAKE_AUTH": KEYED}), self.assertRaises(guard.SpendBlocked):
            core.send(self.cfg, "claude", "hi")
        self.assertFalse((self.tmp / "log").exists())
        self.assertEqual(store.messages("claude"), [])

    def test_link_bots_cannot_be_messaged(self):
        with self.assertRaises(adapters.SendError):
            core.send(self.cfg, "duet", "hi")


class Scan(Case):
    def test_reads_an_agent(self):
        agents, items, problems = scan.scan(self.cfg)
        a = agents[0]
        self.assertEqual((a.name, a.bot, a.missing, a.queue, problems), ("comments", "grok-bot", ["tools/gone.py"], 1, []))
        self.assertEqual({(r.category, r.name) for r in a.reads},
                         {("Rules and gates", "agents/comments/hooks/hooks.md"), ("Apps and web", "Attio"), ("Other repos", "me/my-voice")})
        self.assertEqual((items[0].rag, items[0].draft), ("red", ""))

    def test_flags_an_agent_with_no_live_schedule(self):
        self.assertFalse([f for f in core.state(self.cfg)["findings"] if "no live schedule" in f["title"]])
        store.save_routines("grok-bot", [{"name": "Something else"}])
        self.assertTrue([f for f in core.state(self.cfg)["findings"] if "no live schedule" in f["title"]])

    def test_routines_from_claude(self):
        store.save_routines("claude", [
            {"id": "1", "name": "A", "cron_expression": "CRON_TZ=America/Toronto 47 6 * * 2-6", "enabled": False,
             "mcp_connections": [{"name": "Google_Drive"}], "last_run": {"status": "ROUTINE_RUN_STATUS_FAILED", "fired_at": "x"}},
            {"id": "2", "name": "B", "hearth_channel_id": "c"}])
        a, b = sorted(store.routines(), key=lambda r: r["id"])
        self.assertEqual((a["schedule"], a["last_status"], a["apps"], b["bot"]), ("Tue-Sat 6:47 AM Toronto", "failed", "Google Drive", "duet"))
        store.save_routines("claude", [{"id": "1", "name": "A"}])
        self.assertEqual(len([r for r in store.routines() if r["bot"] == "claude"]), 1)

    def test_schedules(self):
        for cron, text in {"6 13 * * *": "Daily 1:06 PM UTC", "0 9 * * 1,3": "Mon,Wed 9:00 AM UTC", "*/5 * * * *": "*/5 * * * *"}.items():
            self.assertEqual(store.plain_schedule(cron), text)


class Records(Case):
    def test_break_that_comes_back(self):
        n = store.report_break("It stopped")
        store.fix_break(n, "Restarted")
        self.assertEqual(store.breaks()[0]["state"], "fix holding")
        store.reopen_break(n)
        self.assertEqual(store.breaks()[0]["state"], "came back")

    def test_database_is_private(self):
        store.log_run("comments", "ok")
        self.assertEqual(stat.S_IMODE((config.home() / "control-center.db").stat().st_mode), 0o600)

    def test_tokens_count_each_answer_once(self):
        d = self.tmp / "logs" / "p"
        d.mkdir(parents=True)
        line = lambda out: json.dumps({"type": "assistant", "timestamp": "2026-01-01T00:00:00Z", "cwd": "/x/proj",
                                       "message": {"id": "m", "usage": {"input_tokens": 5, "output_tokens": out}}})
        (d / "a.jsonl").write_text(line(1) + "\nnot json \"usage\"\n" + line(9))
        self.assertEqual(token_history(self.tmp / "logs"), [{"day": "2026-01-01", "project": "proj", "input": 5, "cached": 0, "output": 9}])

    def test_reading_vendor_output(self):
        self.assertEqual(last_json('noise\n{"a": 1}\n{"b": 2}'), {"b": 2})
        self.assertEqual(limits({"five_hour": {"used_percent": 40}})[0]["label"], "Five hour")

    def test_command_line(self):
        for args in (["scan"], ["agent", "comments"], ["health"], ["usage"], ["routines"], ["breaks"], ["doctor"]):
            with mock.patch("builtins.print"):
                self.assertEqual(cli.main(args), 0, args)
        with mock.patch("sys.stderr"):
            self.assertEqual(cli.main(["send", "nobody", "hi"]), 1)


class Dashboard(Case):
    def setUp(self):
        super().setUp()
        self.srv = server.make(0)
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()
        self.addCleanup(self.srv.server_close)
        self.addCleanup(self.srv.shutdown)
        self.url = f"http://127.0.0.1:{self.srv.server_address[1]}"

    def call(self, path, body=None, **headers):
        try:
            with urllib.request.urlopen(urllib.request.Request(self.url + path, body, headers)) as r:
                return r.status, r.read().decode()
        except urllib.error.HTTPError as e:
            return e.code, e.read().decode()

    def test_only_its_own_page_can_use_it(self):
        self.assertEqual(self.call("/api/state")[0], 403)
        self.assertEqual(self.call("/api/send", b'{"bot":"claude","text":"hi"}')[0], 403)
        self.assertEqual(self.call("/", Host="evil.example")[0], 403)
        self.assertFalse((self.tmp / "log").exists())

    def test_page_can_read_and_send(self):
        token = self.call("/")[1].split('TOKEN="')[1].split('"')[0]
        h = {"X-Control-Center": token}
        self.assertEqual(json.loads(self.call("/api/state", **h)[1])["agents"][0]["name"], "comments")
        self.assertEqual(self.call("/api/send", b'{"bot":"claude","text":"hi"}', **h), (200, '{"text": "echo hi"}'))
        self.assertEqual(self.call("/api/send", b'{"bot":"duet","text":"hi"}', **h)[0], 400)


class Mcp(Case):
    def test_tools(self):
        try:
            import mcp  # noqa: F401
        except ImportError:
            self.skipTest("the optional mcp package is not installed")
        import asyncio
        from control_center.mcp import build
        tools = {t.name for t in asyncio.run(build().list_tools())}
        self.assertEqual(tools, {"list_agents", "get_agent", "get_health", "log_run", "report_break", "save_routines"})


if __name__ == "__main__":
    unittest.main()
