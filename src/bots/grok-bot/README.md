# Grok Bot

**Status:** the shared side is built. Nothing has been tried on a real Grok bot yet. To finish it, follow [BUILD.md](../BUILD.md).

## Plan
One routine with a webhook trigger and no schedule. The app wakes it with `start.ts`, and it calls `get_work` to collect what is waiting. The wake-up carries no instructions, so it doesn't matter whether the bot sees its contents.

## What we know
- A routine can have a webhook trigger with its own address and key. The call sends `Authorization: Bearer <key>` and a JSON body. (Read, not tested.)
- It connects to `/mcp` by sign-in, from cursor.com.
- Routines belong to each bot, so each one reports under its own name, in `reporter`.
- One user reports that a webhook start doesn't count as approval to send something. (Read, not tested.)

## Find out
- Is the address and key format in `start.ts` right?
- Can a bot pause, resume and change its own routines when asked by `get_work`?
- Does a routine work with only a webhook and no schedule?
- What does the webhook answer when the routine is paused or usage has run out?
- Only one bot can be woken today. The others collect their changes when they next call `get_work`. Is that enough, or does each bot need its own webhook?
- Does it still ask before sending, after an approval given in this app?

## Owner does
Ask one bot to add a webhook trigger to a harmless test routine, then paste its address and key into Settings. Never into a chat.

## What it can reach

| Needed for | Can it? | Tested or read |
|---|---|---|
| Read the private repos `my-agents`, `my-voice`, `my-stories`, `my-preferences` | | |
| Push to `my-agents` | | |
| Attio | | |
| Gmail: read, draft, send | | |
| OneDrive, through Microsoft 365 | | |
| Search the web | | |
| Use a browser with the owner's sign-ins | | |

## Done when
- [ ] The app starts the test routine and it reports back with `log_run`.
- [ ] It can read the agents repo.
- [ ] One real routine runs once from the app, with its own schedule paused.
