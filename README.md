# Control Center

See, message and audit every AI bot you run, from one place, on the plans you already pay for.

It reads your agent folders, shows what runs, when, and which files and apps each agent pulls from, keeps one queue of what is waiting for you, and flags what is broken or wasting tokens. It runs on your own computer.

## Set up

You need a Mac or Linux computer and [uv](https://docs.astral.sh/uv/) (`brew install uv`). uv fetches the right Python for you.

In the folder that holds this repo and your agents repo:

```bash
uv tool install "./control-center[mcp]"
cctl init --repo ./my-agents
cctl doctor
cctl serve
```

`doctor` tells you what to install or sign in to. `serve` opens the dashboard.

## Commands

| Command | What it does |
|---|---|
| `cctl scan` | Lists your agents, which bot runs each, and what is waiting |
| `cctl agent NAME` | Shows every file, app and repo one agent reads |
| `cctl health` | Lists what to fix and where to save tokens |
| `cctl send claude "..."` | Sends a message on your plan; add `--new` for a new chat |
| `cctl usage` | Shows tokens and plan limits |
| `cctl routines` | Lists scheduled routines |
| `cctl breaks` | Lists, adds, fixes or reopens things that broke |
| `cctl log AGENT ok "..."` | Records a run |
| `cctl serve` | Opens the dashboard |

## No extra spending

Vendor tools use your plan when you are signed in, but switch to pay-per-use if they find an API key. Control Center removes those keys before it sends anything. For Claude it also refuses to send if it can't confirm you are on a plan, and for Muse it waits until you confirm it. Messages still count toward your plan's normal limits.

One switch is outside its reach: if extra usage is turned on in your Claude account, Claude can bill you after your limit runs out. Turn it off at claude.ai/settings/usage.

## Keep the routine list fresh

Claude's scheduled routines have no documented list a program can read, so Claude passes them over:

```bash
claude mcp add --scope user control-center -- cctl mcp
```

Then ask Claude Code: "List my scheduled tasks and save them to Control Center." This uses a little of your plan. You can also load a file with `cctl routines --file routines.json`.

## Your agent folders

Control Center expects `agents/<name>/instructions.md`. These parts are optional:

- `hooks/`, `skills/`, `tools/`, `data/`: used to sort what an agent reads
- `data/queue/*.json`: one file per open item, with `title`, `rag` (`red`, `amber` or `green`), `rag_reason`, `action`, `added`, `link` and `draft`
- A table in the repo's README with the columns Folder, Channel, What it does and Runs

## Where your data lives

Settings and history are in `~/.control-center/`, never in this repo. The dashboard only answers your own computer.
