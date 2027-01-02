# Dots

OpenAI's always-on agents, inside ChatGPT. Kept apart from [ChatGPT](../chatgpt/README.md): a dot runs scheduled work, and ChatGPT is for building.

**Status:** the shared side is built. Not tried on a real dot yet.

## How it works
- A dot has no plugins or sign-in of its own. It uses the ones on the ChatGPT account, so the sign-in can't say who is calling. Dots therefore has its own address, `/mcp/dots`, added in ChatGPT as a second plugin called Control Center Dots.
- Only a sign-in from ChatGPT counts as Dots there. Any other bot that uses the address stays itself.
- Both plugins are visible to ChatGPT and to the dot. The setup message tells the dot which one is its own, and nothing can enforce that.
- It collects work with `get_work` from an hourly check-in.

## What we know (read, not tested)
- OpenAI's page on dots names only "supported plugins", and doesn't say whether a custom MCP server counts. Others report that it does.
- Background actions go through automatic approval checks, and some may stop to ask the owner.
- ChatGPT can be told of changes by an MCP server, through MCP Events, and a dot can subscribe. That would wake it at once, and replace the hourly check-in. Whether it works for a custom server isn't documented.

## Find out
- Does ChatGPT accept `/mcp/dots`, whose sign-in belongs to `/mcp`?
- Can the dot use `get_work` and `log_run`, and does a check-in with nobody there stop to ask?
- Does it keep to its own plugin?
- Does `events/subscribe` arrive when it is asked to watch for work?

## Done when
- [ ] It connects, and Settings shows Dots, not ChatGPT, as just connected.
- [ ] It collects one test and reports back.
- [ ] An hourly check-in collects a job with nobody there.
- [ ] Control Center can wake it.
