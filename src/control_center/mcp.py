"""The MCP server: how your bots read from and report to Control Center.

A bot has to call these tools; nothing here can push a message into a bot.
"""
from __future__ import annotations

from . import core, scan, store
from .config import load


def build():
    from mcp.server import MCPServer
    server = MCPServer("control-center")

    @server.tool()
    def list_agents() -> list[dict]:
        """List every agent: which bot runs it, when, and how many items are waiting."""
        return [{k: getattr(a, k) for k in ("name", "bot", "description", "runs", "queue")} for a in scan.scan(load())[0]]

    @server.tool()
    def get_agent(name: str) -> dict:
        """Get one agent's details: what it reads, what is missing, and its open items."""
        return core.agent_detail(load(), name) or {"error": f'No agent called "{name}".'}

    @server.tool()
    def get_health() -> list[dict]:
        """List what needs fixing, what is worth a look, and where tokens could be saved."""
        return core.state(load())["findings"]

    @server.tool()
    def log_run(agent: str, status: str, summary: str = "") -> str:
        """Record that an agent finished a run. Status is ok, failed or waiting (for the person's approval).
        Keep the summary to one line, with no secrets or contact details."""
        store.log_run(agent, status, summary)
        return "Logged."

    @server.tool()
    def report_break(what: str, agent: str = "") -> str:
        """Record something that broke, in one plain sentence."""
        return f"Recorded as break {store.report_break(what, agent)}."

    @server.tool()
    def save_routines(bot: str, routines: list[dict]) -> str:
        """Refresh the routine list for one bot. First list the bot's scheduled tasks with your own tool, then pass
        every one of them here, including paused ones, with: id, name, cron_expression, enabled, next_run_at,
        last_run, last_status, bot ("duet" if it posts in a Duet channel), apps (names of connected apps) and prompt (first 500 characters)."""
        if bot not in load().bots:
            return f'No bot called "{bot}". Choose one of: {", ".join(load().bots)}.'
        return f"Saved {store.save_routines(bot, routines)} routines."

    return server


def run() -> None:
    build().run()
