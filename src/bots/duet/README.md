# Duet

**Status:** built and tested with a stand-in. The first wake-up test on a real channel is next.

- `channels.ts`: the channels, their button wording, the message pasted into each one, and what comes with the work.
- `../../waits.ts`: the open calls.

## How it works
1. A channel calls `wait_for_work` with its own name. It gets a task at once and sits idle. Checking on the task doesn't use the model.
2. The owner approves, skips or asks for changes on a queue item, or changes one of the channel's schedules.
3. The task completes with that work, and the channel wakes in the same thread. Answers made within a few seconds of each other arrive together.
4. The channel does the work, updates its live source and `my-queue`, reports each item with `log_run`, and waits again.

Work is only taken when the channel checks in, so nothing is lost while it isn't listening. A new wait for a channel ends the older one. Each wait renews itself after five days, because Claude follows a task for at most seven.

## Known limits
- It uses the Claude account's connector, so it signs in as Claude.
- It needs a connection that supports MCP tasks. One developer saw Duet sometimes connect without it. Then `wait_for_work` says so once and asks it to stop, and Settings shows "Can't listen yet".
- If a channel goes quiet for 20 minutes, the owner is told at the next half-hour check.
- Morning brief and Check-ins (Heartbeat) are built into Duet. Only the owner can switch them, on claude.ai/messages, under Settings, Notifications.
- It can't be given whole jobs yet.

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
- [ ] The wake-up test passes in contact-pipeline.
- [ ] One approved contact lands in Attio, once, and leaves the queue.
- [ ] A schedule paused from the app is paused in Duet.
- [ ] linkedin-outreach and email-outreach pass the wake-up test.
- [ ] One approved email goes out exactly as written, once.
