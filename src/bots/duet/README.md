# Duet

**Status:** built and tested with a stand-in. The first wake-up test on the real Duet is next.

- `channels.ts`: the message for Everything, the button wording per channel, and the rules that travel with the work.
- `start.ts`: the doorbell.
- `../../waits.ts`: the open calls.

## How it works
Duet's main channel, Everything, is the dispatcher, the same way one main Grok bot passes work to the others.

1. Everything calls `wait_for_work` with channel "everything". It gets a task at once and sits idle. Checking on the task doesn't use the model.
2. The owner answers a queue item, writes an instruction in their own words, or changes a schedule.
3. The task completes with that work, each piece marked with its channel. Everything passes it on word for word and waits again straight away.
4. The channel does the work, updates its live source, and reports each item with `log_run`.

Nothing is lost if a hand-off fails. Every item has its own id, and the owner is told when one hasn't been reported within three hours.

An instruction carries the numbered list the owner was looking at, so "approve 1 to 3" is never a guess. If it is unclear, Duet does nothing and asks.

A channel can also listen for itself with its own name. Whichever asks first gets the item, once.

Work is only taken when the channel checks in, so nothing is lost while it isn't listening. A new wait for a channel ends the older one. Each wait renews itself after five days, because Claude follows a task for at most seven.

## The doorbell
The open call is free and quick, but it ends when its thread does. The doorbell covers that.

1. Duet makes a scheduled task in its main chat with no schedule. The owner adds an API trigger to it and pastes the Fire URL and token in Settings.
2. Work arrives. If Everything polled its open call in the last two minutes, that brings it. Otherwise this app fires the task.
3. The task posts "Control Center has work" in the main chat. Everything then calls `wait_for_work`, which hands over the work and opens a new call.

It rings once until the work is collected, again after 10 minutes, and three times at most. Then the owner is told. Each ring is a short run on the owner's plan, at most 30 an hour. The test ends the open call first, so it proves the doorbell alone.

Read, not tested: that a task Duet made can be given an API trigger, and that firing it posts in the main chat. Its scheduled cues already work that way.

## Known limits
- It uses the Claude account's connector, so it signs in as Claude.
- It needs a connection that supports MCP tasks. One developer saw Duet sometimes connect without it. Then `wait_for_work` says so once and asks it to stop, and Settings shows "Can't listen yet".
- If a channel goes quiet for 20 minutes, the owner is told at the next half-hour check.
- Morning brief and Check-ins (Heartbeat) are built into Duet. Only the owner can switch them, on claude.ai/messages, under Settings, Notifications.
- Whole jobs go to Everything, which starts a fresh thread for each. Tested with a stand-in, not yet on the real Duet.

## Find out
- Can Everything pass a message or task to another channel by itself, or does it ask first?
- Can a channel change its own schedule when Everything asks it to?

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
- [ ] The doorbell test passes.
- [ ] The wake-up test passes in Everything.
- [ ] One approved contact lands in Attio, once, and leaves the queue.
- [ ] A schedule paused from the app is paused in Duet.
- [ ] Everything passes an item to its channel, and the channel reports it.
- [ ] One approved email goes out exactly as written, once.
