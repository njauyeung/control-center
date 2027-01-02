# Roadmap

Each step is useful on its own. Don't start one until the step before it is in daily use.

- [x] **0.2 On your phone.** Web app, notifications, connector.
- [x] **0.4 Control.** The app owns Claude's schedules: pause, run, edit, switch models, and learn from past problems. Replaces chat.
- [x] **0.5 Sturdier.** One Claude task for every model, an alert when a run goes quiet, and backup.
- [ ] **0.6 One adapter per bot.** The folders are in `src/bots/`, each with its own plan and checklist. Claude is built, and so is the shared side: collecting work, changing schedules and moving a job between bots by hand. Each bot now finishes its own folder with `src/bots/BUILD.md`.
- [x] **0.7 Decisions flow back.** Approve, edit, skip or ask for changes in the queue, or write an instruction, and Duet wakes and passes it to the right channel. Prove it on real channels: contact-pipeline first, email last.
- [x] **0.11 Reports.** Bots save whole briefings, to read in one place. Agents and memory moved into Settings.
- [x] **0.8 Switch bots.** Shipped in 0.23: pick who runs each agent and when. The new bot shows it is ready before the old one stops.
- [x] **0.9 Flow map.** Draws trigger, reads, approval and output for each agent from its Connections table. Steps the owner adds join agents and can become jobs.
- [x] **0.13 Two queues.** Work for the owner and work between bots are shown apart, with a log for each.
- [x] **0.14 Every document on the map.** Each workflow shows what starts it, every app and document it reads, approvals and results.
- [x] **0.17 Live queue.** Queues can live in the app, with claims, a daily archive to GitHub, and suggested rules and agent fixes.
- [x] **0.20 Chat.** Write to one bot, several or all from one page, and read their answers there.
- [x] **0.21 Task queues.** One board of every piece of work by the stage it has really reached. Chat shows replies within seconds of a bot writing them.
- [x] **0.24 One line per schedule.** Bot, how often, time, pause and run on one line, with each bot's status on top. Run takes a note for that run only.
- [x] **0.22 OneDrive.** Bots with no OneDrive link of their own use this app's.
- [ ] **0.30 Usage.** What is left of each bot's plan on its card, all limits in Settings, refreshed by a button. The app's side is built. The helper that reads the numbers is next.
- [ ] **0.12 Chains.** Start a step when everything that feeds it has finished, instead of at a set time. Only for steps the owner has turned on.
- [ ] **0.10 Trends.** Keep daily run and queue counts to show what is growing.
- [ ] **1.0 Shareable.** A one-click deploy button, a sample agents repo, a public demo with made-up data, and a licence.

## Plan for 0.6 to 0.8 (proposed 2026-12-27)

One shared connector at `/mcp`, and one adapter file per bot in `src/bots/`. Claude and Duet get separate adapters: they share an account, but only Claude can be started from outside.

| Bot | How a run starts | How the app switches a job off |
|---|---|---|
| Claude | At once, through the runner's API trigger | It stops sending the start |
| Grok Bot | At once, through a routine's webhook | It stops sending the start |
| Duet | At once, because its main channel keeps a call open | The channel switches its own schedule off |
| Muse | At its next check-in | The check-in gets no work |

Each adapter says what its bot can do (start, stop, report, take decisions). The page only shows controls that bot supports. Each has its own test: start or check in, read the agents repo, report back. A bot can't be given work until its test passes.

**Decisions.** The app never edits queue files. It saves the owner's decision (approve, edit, skip), holds it until the owner sends the batch, and hands it once to the bot that made the item. That bot does the work, reports the result, and removes the queue file as it does now. Each approval covers one item and the exact text shown.

**Switching.** A job can move to another bot only when that bot has passed its test and can reach every app the job needs. One bot holds a run at a time. The owner switches by hand first; the app may suggest a switch, never make one, until that has proved reliable. A run that may already have sent something is never handed over automatically.

**Order.** Claude, then Grok Bot, then Duet, then Muse. Then decisions, starting with an agent that sends nothing. Then switching.
