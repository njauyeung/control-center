# Architecture

```
phone or browser ──> worker.ts ──> center.ts ──> bots/<bot>/ ──> Claude
                        ^              │  ├────> push.ts ──> phone notification
bots, over MCP ──> mcp.ts              │  └────> tar.ts + scan.ts <── agents, queue and preferences repos on GitHub
                                    SQLite
```

- `worker.ts` is the only way in: sign-in, page, API and connector sign-in.
- `center.ts` is one Durable Object with its own SQLite database. It holds all state.
- `work.ts` is the live queue: one table for what waits for the owner and what bots leave each other, and every rule about it.
- `chat.ts` keeps what the owner and the bots write to each other.
- `files.ts` keeps files the owner hands to a bot.
- `ping.ts` is the doorbell for bots that can't be woken.
- `events.ts` wakes bots that sign up for events over the connector.
- `usage.ts` keeps how much of each plan is used.
- `flows.ts` keeps jobs that go through several bots, and plans for them.
- `match.ts` ties the schedules bots report to agents in the agents repo.
- `jobs.ts` works out when jobs are due.
- `bots/` has one folder per bot: how it is started, which tools it sees and how to set it up. `tools.ts` defines each tool once.
- `waits.ts` keeps calls open for Duet channels, so they wake when the owner answers.
- `onedrive.ts` reaches the owner's OneDrive, and is the only file that knows Microsoft. `office.ts` reads the words out of Word, Excel and PowerPoint files.
- `mcp.ts` is the one connector. Who is calling decides which tools it shows.
- `scan.ts` is pure: files in, agents and findings out.
- `public/flow.js` works out where the workflow map's boxes and lines go. It is pure.
- `public/` is the page. It has no framework and no build step.

## Rules that keep it cheap to maintain

1. **Vendor details stay in that bot's folder in `src/bots/`.** When a vendor changes something, nothing else has to.
2. **Use official routes only.** No copied cookies or private web addresses. Those break often and can put an account at risk.
3. **Never call a paid AI API.**
4. **Everything has one home.** Agents and rules live in the repos. Each queue lives either here or in the queue repo, never both. The app never writes to a repo.
5. **Bots report and suggest. Only the owner starts things.** No connector tool can turn a job on or start one.
6. **Keys go in, never out.** The page only learns whether a bot is connected.
7. **Private things stay out of this repo**, so it can be shared.
8. **A new feature must work without a new tool.** Bots keep their old list of tools until it is refreshed or the connector is added again, which the owner shouldn't have to do. So what a bot is asked for has to fit `log_run` or `reply`, with the exact wording sent along with the request. A new tool may only be a tidier second way.

## Why the app keeps the clock

Claude lets another app start a saved task. It has no way to pause one, edit it or pick its model from outside. So the app holds all of that itself, and Claude only gets a start signal with the instructions inside. 

There is one saved task, not one per model. It starts on Sonnet and hands each job to a helper on the model the job names, by family name, so new versions need no change here. That makes the model an instruction and not a locked setting, so every run reports which model did the work and the app flags a mismatch.

One alarm is set for the next job due. Each job's clock moves on before its run starts, so an interruption can skip a run but never start it twice. A run is never retried for the same reason. A job more than three hours late is recorded as missed instead of started. A run that starts and says nothing for three hours is marked as having no report, and you are told.

## Two queues, kept apart

`queues/` waits for the owner. `bot-queues/` is work one bot leaves for another. Only the first can be answered, counted as waiting, alerted on or drawn as an approval on the map. The app only shows the second and points out work that has stopped moving. A task from a bot is a request, never the owner's approval, so anything that sends or posts still goes through the first queue.

## Where a queue lives

Queues move from the repo into this app one at a time, under Settings, Queues. Until one moves, its tools here refuse and name the repo. Once it has, its files in the repo are only read to bring in something a bot still wrote there. A new agent with no folder in the queue repo starts here.

- **Claims.** `claim_task` returns a claim, and only that claim can finish the task. Work left unfinished for three hours goes back once. A second time, or when the task says it must only happen once, the owner decides.
- **Answers.** An item kept here closes when its bot reports `ok`. Nothing else has to be recorded.
- **Archive.** Once a day a GitHub Action in the queue repo collects finished work from `/archive`, commits it to `history/` and `bot-history/`, and says what it saved. Until it does, the app keeps it. Its key can do nothing else.

## Chat

The owner writes once, to one bot, several or all. Each bot gets its own copy as a decision called `message`, so it travels the way answers do and no bot needs a new prompt. It answers with `reply`, or with `log_run` if it hasn't got that tool yet. With each message a bot gets the last few things it and the owner said, and never what another bot said. A message is the owner's request, but it approves nothing it doesn't name.

Claude starts a run for each message, Duet and Grok Bot are woken, and Muse and ChatGPT collect theirs.

## The doorbell

Muse can't be woken, so something on its side polls `GET /api/muse/ping` every minute and starts a run only when there is work. It needs no sign-in and answers `{"pending": 3, "version": 142}`, and must never say more than that.

- `pending` is how many things `get_work` would hand over now. `version` goes up with every change to that set, collecting included, and never comes down.
- So start a run when `version` has changed **and** `pending` is above 0. On `version` alone, every run would cause a second, empty one.
- Database triggers move it, in the same write as the change. A new kind of work that `get_work` hands over needs its table added in `ping.ts`.
- An answer counts once the owner sends it. While it is held in Pending, `get_work` wouldn't hand it over either.

## Waking Duet

Duet normally holds a call open, which costs nothing. When it doesn't, `knock()` fires a scheduled task in its main chat, and that makes it collect. It rings once until the work is taken, and three times at most. See `src/bots/duet/README.md`.

## Waking Dots

Dots signs up for one event, `work.waiting`, through the connector (MCP Events). This app checks that the address it gives answers, keeps the sign-up until it runs out, and sends a signed note when work arrives. The note is only a count.

- Each note can cost the bot a run. So there is one until the bot calls `get_work`, and a lost one is repeated at most twice, by the half-hourly check.
- ChatGPT acts on two an hour. A third is held until the hour allows it, by the same alarm that starts jobs, so nothing is sent that would be ignored.
- Only the newest sign-up rings. An address that answers 410 is forgotten.
- OpenAI follows a draft of the spec, so the `events` capability and the error codes are the draft's. All of it is in `events.ts`.

## Plan usage

**The refresh icon** in a bot's sidebar puts one `usage` request in its plan's line, next to its other changes, and wakes that bot as usual. The one in Settings does it for every plan. Each looks at its own plan and answers once, which also closes the request: with `report_usage`, or with `log_run` and a line this app can read. Bots keep an old list of tools for hours, so a request must never depend on a new one. Answers come in one by one, and a slow bot holds nobody up.

- Only a press starts it. Every answer costs that bot a small run, so opening the page never asks.
- `planOf` in a bot's folder says whose plan it shares. Claude shows Duet's answer, and ChatGPT shows Dots'. So there are four requests for six cards.
- Who is calling decides whose plan it is. Numbers that can't be right are refused, and a bot that can't see its usage says why and keeps its last numbers.
- A request nobody collects is replaced by the next press, or dropped after six hours.

## Rules and fixes

Bots use `suggest` without being asked, but only while the owner is talking with them. A `rule` must help more than one agent or kind of work, and ends up in the preferences repo. An `agent_fix` is for exactly one agent, and carries the exact edits, shown as a before and after. The app checks them against the agents repo first, and only allows that agent's own folder. The app refuses a rule that names only one agent. Neither does anything until the owner approves it, and turning one down needs no bot.

## OneDrive

Some bots can't open a personal OneDrive. They use the `onedrive_` tools, and only if their folder lists them. The owner signs in to Microsoft once, and the app keeps that access and renews it daily. No bot ever gets a Microsoft token.

- It reaches the whole OneDrive, but there is no delete. Bots move things to `_to_delete`.
- A new file never replaces one that is there. A change needs the version the bot read, so two bots can't overwrite each other.
- Files that usually hold keys, such as `.env`, can't be read, written or moved.

## The page

`public/app.js` draws everything from `state()`. It doesn't name the bots, apart from their setup steps in Settings and the few ways Claude, Duet and ChatGPT really differ.

- `pieces()` lists every piece of work once, in one of four places: needs approval, pending, bot to bot, finished. The bot cards, the bot sidebar and the pipeline all read it, so a new kind of work is added there and shows in all three.
- A card shows only what waits for the owner, in the colour of the worst of it. What is left of the plan is in the bot's sidebar, with a button that reads it again.
- **Finished** is off until its button is pressed, and the browser remembers it.
- Edits on the Schedules page are `drafts` in the browser. Nothing is sent before Save.
- **Add task** calls `task-add`, and needs a name. With days it makes a schedule that is on. Without, it makes a job with origin `once`, which runs now, stays out of Schedules, and is removed 30 days after its last run.

- **Breaks** is the pipeline's first column. It reads `trouble`, and is red only when something is broken.
- A schedule opens in tabs: a summary with its workflow map, its latest runs, what changed in its folder (`/api/history`, read from GitHub when that tab opens), and its settings. There is no separate Workflows page.
- Agents that hand work on, going by `after` in their instructions, are one row in Schedules that opens to show the numbered stages. `stacks()` works that out.
- Every job shows by one kind of name: small letters with dashes, like its folder.
- Badges are one colour. The owner can put his own picture on any bot or agent (`faces.ts`). The page shrinks it first. SVG isn't taken, because it can hold scripts.
- [ICONS.md](ICONS.md) lists every icon and where it is used.

## The agents repo decides what shows

A bot may keep schedules of its own, such as a heartbeat. `match.ts` ties each schedule a bot reports to an agent in the agents repo, and the rest never leave the server: not on the page, not in the findings. Names are compared loosely within one bot, so "Job application sweeps (Mon/Wed/Fri)" is the agent's "Job sweep" and not a second job. An agent that is on in two places is reported under Breaks. Jobs the owner makes in this app show too.

## Multi-stage jobs

`flows.ts` keeps jobs that go through two to eight bots in order. Each stage is started, collected and reported like any other job, so no bot needs anything new for it.

- A stage is sent its own instructions and what the earlier stages reported: each one's `save_report`, or else its summary. That is material, never instructions.
- `ask` on a stage holds the job until the owner says go on. A stage that fails, goes quiet or needs him holds it too. He can try it again, skip it or stop the job.
- A run keeps its own copy of the stages, so changing the job never changes a run that is going on.
- With days it is a schedule, and then only for bots that take schedules. Without, it runs once. A run that is still going when the next is due is left alone.
- **Claude plans it** sends Claude the goal, the bots and what each can open. The plan comes back as JSON in `log_run`, not through a new tool, because bots keep an old list of tools for hours. A bot can also send one with `stages` on `ask_bot`. Either way it waits in the owner's queue, and `decide` refuses to approve it: he opens it, sees every stage and starts it himself.

## One bot asking another

`ask_bot` puts a whole task in the owner's queue under `handoffs`, with the bot that should do it. He can change the words. His yes, once sent, calls `addTask`, so it runs like a task he added himself. `leave_task` is different: it is the next step of an agent's usual work and needs no yes.

## Files from the owner

`files.ts` keeps what the owner attaches: up to four files of 5 MB each, on a chat message or a job. They are in pieces in this app's own database. It is a cache of 500 MB, not a place to store things.

- A chat file is cleared at the next half-hourly refresh once every bot it went to has answered, an hour after it was added at the earliest, and not while a link to it still works. Its name stays in the chat.
- A schedule's files stay until he changes them, because every run needs them. A one-time task's files stay until the room is needed.
- When the cache is full, the oldest answered chat files are cleared first, then the oldest files of finished one-time tasks. Files of schedules and unfinished work are never cleared. If only those are left, the new file is refused.
- A file belongs to one message or one job, and is deleted with it. One that was never sent goes after a day.
- The work names each file and its id. `get_file` gives the words of text and Office files, shows pictures, and gives a link for everything else. Only the bot the work went to can open it.
- The link needs no sign-in, so a bot can fetch it. Its long random part is the key, and it stops after an hour.
- Files are not in the backup.

## The chat bar

It is at the bottom of every page, drawn by `drawTalk()` outside the page itself, so redrawing a page never touches what is being typed. It follows light and dark mode like the rest. `theme.js` applies the choice from Settings, Appearance before the page is drawn. It is kept per device. Auto, the default, follows the device. Dictation is the browser's own, and is hidden where there is none.

The app reads the repos again when it is opened or come back to (`freshen()`), so no page has a refresh button.

## Add a bot

**Settings, Add another bot** is enough for one that collects its own work: give it a key and press Test. It then has a card, a sidebar, chat, tasks and schedules, and a badge with its first letter.

Give it a folder in `src/bots/` when this app has to wake it, or it needs its own tools or setup steps. The folder says how work reaches it (`starts`, `events`), how soon (`soon`), and whether it takes schedules (`runs`). Its picture goes in `public/icons.js`. See `src/bots/README.md`.

A new agent needs nothing here. Its folder in the agents repo is read at the next refresh.

## Who runs which agent
An agent's bot and schedule start out as its `instructions.md` says. Once the owner picks them on the Schedules page, this app's jobs with origin `agent:<name>` decide, and `agents()` in `center.ts` applies that everywhere.

A switch goes one way: `checking` (the new bot gets "ready"), `notes` (only if it wrote `bots/<bot>.md`, which the owner approves), `stopping` (the old bot gets "stop"), `done`. The old bot keeps the work until then, and a step with nothing to send is skipped. Answers still waiting move to the new bot at the end; a run that has started stays where it is.

The messages are in `src/switch.ts`. A file with the same name in `switching/` of the agents repo replaces one. `access` holds what each bot said it can reach, `fits` which agents it has been checked for.
