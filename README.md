# Control Center

One private web app for every AI bot you run. Check it from your phone, get a notification when something needs you, and send commands back, on the plans you already pay for.

- **Overview:** what is broken, every routine and when it last ran
- **Queue:** everything waiting for you, most urgent first
- **Bots:** message a bot, get its answer, approve or refuse what it wants to do
- **Agents and memory:** every file, app and repo each agent reads
- **Health:** what to fix, where tokens are wasted, and whether past fixes held

It runs on Cloudflare and fits the free plan for one person.

## Put it online

1. In Cloudflare, open **Workers & Pages**, choose **Create**, then import this GitHub repo. Keep the name `control-center` and deploy.
2. Open the new Worker's **Settings**, then **Variables and Secrets**. Add a secret called `APP_PASSWORD` with at least 12 characters, and deploy it.
3. Open the Worker's web address and sign in. The app walks you through the rest.

Every push to `main` updates the app by itself.

## How messages travel

| Bot | You to the bot | The bot to you |
|---|---|---|
| Claude | Starts a scheduled task through its API trigger | The connector |
| Grok Bot, or anything with a webhook | Calls its webhook | The connector |
| Duet, or anything that checks in | The bot collects messages through the connector | The connector |
| Muse, or anything that needs a key | The bot collects messages through the connector | The connector |
| Anything closed | You copy the message and open the app | Not possible |

The connector is a private MCP server at `/mcp`. Each bot signs in to it once, with your password or with a key made for that bot in Settings.

## No extra spending

The app never calls a paid AI API, and refuses a paid Anthropic key if you paste one. Messages count toward your normal plan limits. If usage credits are on in your Claude account, Claude can bill you after those limits run out, so keep them off.

## Your agents repo

Each agent is a folder with `agents/<name>/instructions.md`. These parts are optional:

- `hooks/`, `skills/`, `tools/`, `data/`: used to sort what an agent reads
- `data/queue/*.json`: one file per open item, with `title`, `rag` (`red`, `amber` or `green`), `rag_reason`, `action`, `added`, `link` and `draft`
- A table in the repo's README with the columns Folder, Channel, What it does and Runs

## What is private

Your data, keys and history live in your own Cloudflare account, never in this repo. Saved keys are never shown again. Notification text is fetched by your phone from the app, so it doesn't pass through Apple or Google.
