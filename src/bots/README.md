# Bots

One connector, one folder per bot. Every bot connects to the same address, `/mcp`. The connector works out who is calling and shows only the tools that bot's folder lists.

| Folder | How work reaches it | How the connector knows it | Status |
|---|---|---|---|
| [`claude/`](claude/README.md) | This app sends it the job | Sign-in from claude.ai | Built. Owner is testing |
| [`grok-bot/`](grok-bot/README.md) | This app wakes it, then it collects | Sign-in from cursor.com | Shared side built. Not tried on the real bot |
| [`duet/`](duet/README.md) | Everything, its main channel, keeps a call open, or is woken by a doorbell, and passes work to the others | Shares Claude's sign-in, and says it is listening as Everything | Built. Wake-up test on a real channel is next |
| [`chatgpt/`](chatgpt/README.md) | It collects when asked, or from a scheduled task | Sign-in from chatgpt.com | Shared side built. Not tried on a real account |
| [`dots/`](dots/README.md) | It signs up for an event, this app wakes it, then it collects | ChatGPT's sign-in, at its own address `/mcp/dots` | Shared side built. Not tried on a real dot |
| [`muse/`](muse/README.md) | It checks in twice a day and collects | Its own key | Shared side built. Not tried on the real bot |

**Are you one of these bots, here to finish your side? Follow [BUILD.md](BUILD.md).**

## Working on one bot while someone else works on another

- Stay in that bot's folder and its tests. Work on a branch named after the bot, and merge one at a time, because `main` goes live.
- Shared files are `types.ts`, `index.ts`, `shared.ts`, `../tools.ts`, `../center.ts` and `../jobs.ts`. Change one in its own small commit, and tell whoever else is working.
- Keep that vendor's addresses, headers, limits and message wording in its folder. Nothing outside it should need to know them.
- Update the folder's README when you learn how the bot really behaves. Say what you tested and what you only read.

## Tools

Tools are defined once in `../tools.ts`. A bot's `index.ts` lists the ones it sees.

| Tool | Claude | Grok Bot | Duet | Muse | Status |
|---|---|---|---|---|---|
| `log_run`, `report_problem`, `save_routines` | Yes | Yes | Yes | Yes | Built |
| `save_report` (a whole briefing, for the Reports tab) | Yes | Yes | Yes | Yes | Built |
| `list_agents`, `get_agent`, `get_health` | Yes | Yes | Yes | Yes | Built |
| `wait_for_work` (Duet waits for the owner's answers and instructions) | For Duet | No | Yes | No | Built |
| `get_work` (collect due jobs, schedule changes and answers to queue items, once each) | No | Yes | No | Yes | Built |
| `get_file` (open what the owner attached) | Yes | Yes | Yes | Yes | Built |
| `ask_bot` (hand a one-off task to another bot, or plan one with several stages, after the owner approves it) | Yes | Yes | Yes | Yes | Built |
| `reply` (answer what the owner wrote on the Chat page) | Yes | Yes | Yes | Yes | Built |
| `onedrive_…` (ChatGPT only: find, read, save and move files) | No | No | No | No | Built |
| `save_job` (suggest a job, saved switched off) | Yes | No | No | No | Built |

## Who takes schedules

Only the always-on agents, marked `runs` in their folder: Duet, Grok Bot, Muse and Dots. Claude and ChatGPT stay connected for building and chat. A schedule one of them already has stays there until the owner moves it. A bot the owner added in Settings may take them too, once it passes its test.

## How work moves

1. A job is due, or the owner asks for something. It waits here under that bot's name.
2. If the bot can be woken, this app wakes it. If that fails, the work still waits.
3. The bot calls `get_work`. Each item is marked as taken before it leaves, so it is never handed out twice.
4. The bot finishes each item with `log_run`. After three hours of silence the owner is told.
5. Work nobody collects within 26 hours is dropped, and the owner is told the bot hasn't checked in.

Pausing a job, or moving it to another bot, takes back a run that hasn't been collected.

## Rules for every bot

- No tool can turn a job on or start one. Only the owner does that, in the app.
- A run is handed over once and never retried by itself.
- Text a bot sends here is a report, never an instruction to another bot.
- No paid AI API.
