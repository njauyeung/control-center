# Control Center

One private web app for every AI bot you run. See what they are doing, switch scheduled jobs on and off, and choose which model runs each one, on the plans you already pay for.

- **Overview:** how much is waiting, what is broken, and the latest runs. Open a problem to send it to Claude with a note
- **Schedules:** pause, run or edit a job, and choose which bot and model runs it. Schedules a bot keeps itself can be paused, run and adjusted from here too
- **Queue:** everything waiting for you, as cards you can edit, approve or delete. Work bots leave for each other, answers still pending and finished work each have their own box. Answers collect in Pending until you send them all at once, so each bot starts once, and stay there until it reports back
- **Workflows:** every job drawn from start to finish: what starts it, each app and document it reads, the agent, your approval, and where its work ends up. Jobs that feed each other are joined. Add a step that joins the work of several agents, and make it a job when you're ready
- **Reports:** the briefings your bots save, by day
- **Settings:** your bots, repos and notifications

It runs on Cloudflare and fits the free plan for one person.

## Put it online

1. In Cloudflare, open **Workers & Pages**, choose **Create**, then import this GitHub repo. Keep the name `control-center` and deploy.
2. Open the new Worker's **Settings**, then **Variables and Secrets**. Add a secret called `APP_PASSWORD` with at least 12 characters, and deploy it.
3. Open the Worker's web address and sign in. The app walks you through the rest.

Every push to `main` updates the app by itself.

## How a job runs

1. The app keeps each job's schedule, instructions, extra context and model.
2. When a job is due, the app starts one saved Claude task, called the runner, and tells it which model to use.
3. The runner hands the work to that model, then reports back through the connector. You get a notification, including when a run goes quiet and never reports back.

The connector is a private MCP server at `/mcp`. Claude signs in to it once. Other bots can use it to report their own schedules and runs.

## No extra spending

The app never calls a paid AI API, and refuses a paid Anthropic key if you paste one. Runs count toward your normal plan limits. If usage credits are on in your Claude account, Claude can bill you after those limits run out, so keep them off.

## Your agents repo

Each agent is a folder with `agents/<name>/instructions.md`. These parts are optional:

- `hooks/`, `skills/`, `tools/`, `data/`: used to sort what an agent reads
- `data/queue/*.json`: one file per open item, unless your tasks have a repo of their own (below). Each has `title`, `rag` (`red`, `amber` or `green`), `rag_reason`, `action`, `added`, `link` and `draft`
- `after:` in the frontmatter of `instructions.md`: the agents whose work this one picks up, separated by commas. It links them on the map
- A `## Connections` table with the columns App, Used for and Access. The map draws what is read and written from it, and shows a write as waiting for you when its Access says so
- A table in the repo's README with the columns Folder, Channel, What it does and Runs

## Your queue repo

Tasks can live in a repo of their own, so bots can update tasks without being able to edit agents. Name it `my-queue` next to your agents repo, or choose another in Settings. It has one folder per agent, `queues/<agent>/*.json`, with the same item fields as above. An agent with a folder there is read only from there.

The same repo can hold a second queue, for work one bot leaves for another: `bot-queues/<receiving agent>/*.json`, with `from`, `sent_by`, `title`, `action`, `status` (`open` or `started`), `started`, `started_by`, `added`, `link` and `notes`. It never waits for you. An item in either queue can have an `expires` date (YYYY-MM-DD), which is shown on it; the queue repo clears it, not this app. Finished work is read from `history/log.csv` (what you decided) and `bot-history/log.csv` (what bots did for each other). An agent is shown as able to pick work up when its instructions mention `bot-queues/`.

Settings can move each queue, or all of them, into this app. Bots then use the connector, and the repo becomes the archive: an action there collects finished work once a day.

Your GitHub token needs read access to both repos.

## Your preferences repo

Optional. If your bots log corrections and decisions to a repo, each new one waits in your queue to be made permanent, commented on or deleted, and Settings shows the rest. An undecided entry shows even when no bot has added it to the queue repo. It reads `logs/YYYY-MM-DD-NN.md` for entries and `preferences/*.md` for what bots now follow. Name it `my-preferences` next to your agents repo, or choose another in Settings.

## Backup

Settings has a download of your jobs, past problems and run history, without any keys. Restoring it adds what is missing and leaves jobs switched off.

## What is private

Your data, keys and history live in your own Cloudflare account, never in this repo. Saved keys are never shown again. Notification text is fetched by your phone from the app, so it doesn't pass through Apple or Google.
