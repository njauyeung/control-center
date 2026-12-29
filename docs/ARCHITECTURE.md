# Architecture

```
phone or browser ──> worker.ts ──> center.ts ──> bots/<bot>/ ──> Claude
                        ^              │  ├────> push.ts ──> phone notification
bots, over MCP ──> mcp.ts              │  └────> tar.ts + scan.ts <── agents, queue and preferences repos on GitHub
                                    SQLite
```

- `worker.ts` is the only way in: sign-in, page, API and connector sign-in.
- `center.ts` is one Durable Object with its own SQLite database. It holds all state.
- `jobs.ts` works out when jobs are due.
- `bots/` has one folder per bot: how it is started, which tools it sees and how to set it up. `tools.ts` defines each tool once.
- `waits.ts` keeps calls open for Duet channels, so they wake when the owner answers.
- `mcp.ts` is the one connector. Who is calling decides which tools it shows.
- `scan.ts` is pure: files in, agents and findings out.
- `public/flow.js` works out where the workflow map's boxes and lines go. It is pure.
- `public/` is the page. It has no framework and no build step.

## Rules that keep it cheap to maintain

1. **Vendor details stay in that bot's folder in `src/bots/`.** When a vendor changes something, nothing else has to.
2. **Use official routes only.** No copied cookies or private web addresses. Those break often and can put an account at risk.
3. **Never call a paid AI API.**
4. **Files are the source of truth for agents and tasks.** The app reads the repos and never writes to them.
5. **Bots report and suggest. Only the owner starts things.** No connector tool can turn a job on or start one.
6. **Keys go in, never out.** The page only learns whether a bot is connected.
7. **Private things stay out of this repo**, so it can be shared.

## Why the app keeps the clock

Claude lets another app start a saved task. It has no way to pause one, edit it or pick its model from outside. So the app holds all of that itself, and Claude only gets a start signal with the instructions inside. 

There is one saved task, not one per model. It starts on Sonnet and hands each job to a helper on the model the job names, by family name, so new versions need no change here. That makes the model an instruction and not a locked setting, so every run reports which model did the work and the app flags a mismatch.

One alarm is set for the next job due. Each job's clock moves on before its run starts, so an interruption can skip a run but never start it twice. A run is never retried for the same reason. A job more than three hours late is recorded as missed instead of started. A run that starts and says nothing for three hours is marked as having no report, and you are told.

## Two queues, kept apart

`queues/` waits for the owner. `bot-queues/` is work one bot leaves for another. Only the first can be answered, counted as waiting, alerted on or drawn as an approval on the map. The app only shows the second and points out work that has stopped moving. A task from a bot is a request, never the owner's approval, so anything that sends or posts still goes through the first queue.

## Add a bot

To see its schedules only, use **Settings, Add another bot**, then have it call `save_routines` through the connector. To run jobs on it, give it a folder. See `src/bots/README.md`.
