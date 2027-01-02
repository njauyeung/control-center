# Muse

**Status:** the shared side is built. Nothing has been tried on Muse yet. To finish it, follow [BUILD.md](../BUILD.md).

## Plan
A recurring task at 7:38 AM and 6:38 PM Toronto calls `get_work`, does what is due, and reports with `log_run`. Pausing a job means the check-in gets nothing.

## What we know
- It connects with its own key from Settings, given only through its secure prompt.
- It makes, changes and cancels recurring tasks when asked in its chat.
- No outside way to start it has turned up. Instead, a small script on its side polls `/api/muse/ping`, described under "The doorbell" in [ARCHITECTURE.md](../../../docs/ARCHITECTURE.md).

## Find out
- Can it read a private GitHub repo? Without that it can't run the agents.
- Can it pause, resume and change its own recurring tasks when asked by `get_work`?
- Can one recurring task run at two times a day, or does it need two? How much usage does an empty check-in take?
- Does it stop to ask before each tool call when nobody is there?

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

## Decisions
Queue items Muse makes name it with `"bot": "muse"` in the item JSON, so they can be answered in the app even without an agents-repo folder. The owner's approve, edit, skip or revise arrives in `get_work` as a decision, once. Muse acts on the exact approved text, removes the queue file, and finishes with `log_run` using the decision id. Covered by app tests; the live test waits on Muse getting access to the queue repo.

## Done when
- [ ] A check-in collects one test job and reports back.
- [ ] A second check-in doesn't collect it again.
- [ ] It can read the agents repo.
- [ ] A paused job is never handed over.
- [ ] A live queue decision is collected once, acted on, and reported back.
