# Dots

OpenAI's always-on agents, inside ChatGPT. Kept apart from [ChatGPT](../chatgpt/README.md): a dot runs scheduled work, and ChatGPT is for building.

**Status:** a real dot has signed up for `work.waiting` (2027-01-01).

## How it works
- A dot has no plugins or sign-in of its own. It uses the ones on the ChatGPT account, so the sign-in can't say who is calling. Dots therefore has its own address, `/mcp/dots`, added in ChatGPT as a second plugin called Control Center Dots.
- Only a sign-in from ChatGPT counts as Dots there. Any other bot that uses the address stays itself.
- Both plugins are visible to ChatGPT and to the dot. The setup message tells the dot which one is its own, and nothing can enforce that.
- It signs up for the event `work.waiting`, and this app wakes it when there is work. It then calls `get_work`. If it can't sign up, a check-in every 3 hours is the fallback.

## What we know (read, not tested)
- OpenAI's page on dots names only "supported plugins", and doesn't say whether a custom MCP server counts. Others report that it does.
- Background actions go through automatic approval checks, and some may stop to ask the owner.
- OpenAI says dots can subscribe to MCP Events. Whether that includes a custom server isn't documented.
- ChatGPT may need event-triggered tasks allowed in its settings.
- A dot reported that ChatGPT shows two runs an hour for this subscription. `perHour` in `index.ts` keeps to it.
- ChatGPT Plus limits how much a dot does in a day.

## Find out
- Does ChatGPT accept `/mcp/dots`, whose sign-in belongs to `/mcp`?
- Can the dot use `get_work` and `log_run`, and does a check-in with nobody there stop to ask?
- Does it keep to its own plugin?
- Does `events/subscribe` arrive, from which address, and with what lifetime?

## Done when
- [ ] It connects, and Settings shows Dots, not ChatGPT, as just connected.
- [ ] It collects one test and reports back.
- [ ] Control Center wakes it, and it collects a job with nobody there.
