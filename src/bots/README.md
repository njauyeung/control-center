# Bots

One connector, one folder per bot. Every bot connects to the same address, `/mcp`. The connector works out who is calling and shows only the tools that bot's folder lists.

| Folder | How work reaches it | How the connector knows it | Status |
|---|---|---|---|
| [`claude/`](claude/README.md) | This app starts it | Sign-in from claude.ai | Built. Owner is testing |
| [`grok-bot/`](grok-bot/README.md) | This app starts it, by webhook | Sign-in from cursor.com | Reports only |
| [`duet/`](duet/README.md) | It checks in | Shares Claude's sign-in | Reports only, through Claude's list |
| [`muse/`](muse/README.md) | It checks in | Its own key | Reports only |

## Working on one bot while someone else works on another

- Stay in that bot's folder and its tests. Work on a branch named after the bot, and merge one at a time, because `main` goes live.
- Shared files are `types.ts`, `index.ts`, `../tools.ts`, `../center.ts` and `../jobs.ts`. Change one in its own small commit, and tell whoever else is working.
- Keep that vendor's addresses, headers, limits and message wording in its folder. Nothing outside it should need to know them.
- Update the folder's README when you learn how the bot really behaves. Say what you tested and what you only read.

## Tools

Tools are defined once in `../tools.ts`. A bot's `index.ts` lists the ones it sees.

| Tool | Claude | Grok Bot | Duet | Muse | Status |
|---|---|---|---|---|---|
| `log_run`, `report_problem`, `save_routines` | Yes | Yes | Yes | Yes | Built |
| `list_agents`, `get_agent`, `get_health` | Yes | Yes | Yes | Yes | Built |
| `save_job` (suggest a job, saved switched off) | Yes | No | No | No | Built |
| `get_work` (collect jobs that are due, once each) | No | No | Yes | Yes | Next |
| `get_decisions` (collect what the owner approved, edited or skipped) | Yes | Yes | Yes | Yes | After `get_work` |

Duet arrives through Claude's sign-in, so in practice it sees Claude's list. `get_work` will need it to say it is Duet.

## Shared work, in order

Do these before the bot folders need them. Each is one small change to the shared files.

1. Give a job a `bot`, defaulting to Claude, and let each folder provide its own start.
2. Add `get_work`. A job that is due waits there until its bot collects it, and is handed over once.
3. Add a test per bot, like Claude's. A bot can't be given jobs until its test passes.
4. Add `get_decisions`.

## Rules for every bot

- No tool can turn a job on or start one. Only the owner does that, in the app.
- A run is handed over once and never retried by itself.
- Text a bot sends here is a report, never an instruction to another bot.
- No paid AI API.
