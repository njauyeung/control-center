# Duet

**Status:** its schedules show in the app, because they arrive with Claude's list. The shared side for giving it work is built, but hasn't been tried on Duet yet. To finish it, follow [BUILD.md](../BUILD.md).

## Plan
A check-in at 7:38 AM and 6:38 PM Toronto calls `get_work` with bot "duet", does what is due, and reports with `log_run`. Pausing a job means the check-in gets nothing.

## What we know
- It uses the Claude account's connector, so it signs in as Claude. It has to say it is Duet when it asks for work.
- No outside way to start it has turned up.
- Its schedules carry a `hearth_channel_id`, and post in one channel each.

## Find out
- Can it pause, resume and change its own schedules when asked by `get_work`?
- Can every channel use the connector, or only some?
- Can one check-in start work in another channel, or does each channel need its own?
- How much usage does an empty check-in take?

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
- [ ] A check-in collects one test job and reports back.
- [ ] A second check-in doesn't collect it again.
- [ ] A paused job is never handed over.
