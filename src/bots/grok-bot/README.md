# Grok Bot

**Status:** can report its routines and runs. The app can't start it yet.

## Plan
Same shape as Claude: one routine with a webhook trigger, started by the app, which keeps the schedule. Add `start.ts` here with the webhook call, the saved instructions and a test.

## What we know
- A routine can have a webhook trigger with its own address and key. The call sends `Authorization: Bearer <key>` and a JSON body. (Read, not tested.)
- It connects to `/mcp` by sign-in, from cursor.com.
- Routines belong to each bot, so each one reports under its own name, in `reporter`.
- One user reports that a webhook start doesn't count as approval to send something. (Read, not tested.)

## Find out
- Does the JSON body reach the bot word for word?
- Does a routine work with only a webhook and no schedule?
- What does the webhook answer when the routine is paused or usage has run out?
- One webhook routine for all bots, or one per bot?
- Does it still ask before sending, after an approval given in this app?

## Owner does
Ask one bot to add a webhook trigger to a harmless test routine, then paste its address and key into Settings. Never into a chat.

## Done when
- [ ] The app starts the test routine and it reports back with `log_run`.
- [ ] It can read the agents repo.
- [ ] One real routine runs once from the app, with its own schedule paused.
