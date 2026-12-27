# Architecture

```
phone or browser ──> worker.ts ──> center.ts ──> bots.ts ──> Claude, Grok Bot, other bots
                        ^              │  ├────> push.ts ──> phone notification
bots, over MCP ──> mcp.ts              │  └────> tar.ts + scan.ts <── agents repo on GitHub
                                    SQLite
```

- `worker.ts` is the only way in: sign-in, page, API and connector sign-in.
- `center.ts` is one Durable Object with its own SQLite database. It holds all state.
- `scan.ts` is pure: files in, agents and findings out.
- `public/` is the page. It has no framework and no build step.

## Rules that keep it cheap to maintain

1. **Vendor details stay in `bots.ts`.** When a vendor changes something, that one file changes.
2. **Use official routes only.** No copied cookies or private web addresses. Those break often and can put an account at risk.
3. **Never call a paid AI API.**
4. **Files are the source of truth for agents.** The app reads the repo and never writes to it.
5. **Bots can answer you, not each other.** No connector tool sends a message to another bot.
6. **Keys go in, never out.** The page only learns whether a bot is connected.
7. **Private things stay out of this repo**, so it can be shared.

## Why Claude has two tasks

A Claude task made on the website can be started from outside but can't see your schedules. One made in a Claude chat can change schedules but can't be started from outside. So messages go to the first, and schedule changes wait in a queue that the second collects.

## Add a bot

Most need no code: use **Settings, Add another bot** and choose webhook, checks in, or copy and open. Add a new `Kind` in `bots.ts` only when a vendor needs its own headers or message shape.
