# Muse

**Status:** Muse's side is set up and waiting to connect. The owner confirmed twice-a-day check-ins on 2026-12-28. Still needed: the deployed app address and a `muse` key from Settings, given through Muse's secure prompt. Then press **Test it** in Settings, Other bots.

## Plan
Two recurring tasks, 7:38 AM and 6:38 PM Toronto, call `get_work`, do what is due, and report each item with `log_run`. The morning check-in also calls `save_routines` with the full routine list. Pausing a job means the check-in gets nothing. Until the connector exists, both check-ins finish quietly.

## What we know
- It connects with its own key from Settings, given only through its secure prompt.
- It makes, changes and cancels recurring tasks when asked in its chat.
- No outside way to start it has turned up. The check-in is the way in.
- Changes from `get_work` are applied only to the owner's own routines, never to system jobs or the check-ins themselves, and never as a delete.

## Find out
- Can it read a private GitHub repo? Yes, tested 2026-12-27: roots and files in all four private repos.
- Can it pause, resume and change its own recurring tasks when asked by `get_work`? The tools work, tested 2026-12-28 on a harmless test routine: created paused, resumed, adjusted 9:00 to 9:15, run once, paused again. Doing it from a real `get_work` change is still to test once connected.
- Can one recurring task run at two times a day, or does it need two? It needs two; both are set up. Usage of an empty check-in is still to measure once connected.
- Does it stop to ask before each tool call when nobody is there? Still to test. Connector writes may need approval or a saved permission for the check-in tasks.

## What it can reach

| Needed for | Can it? | Tested or read |
|---|---|---|
| Read the private repos `my-agents`, `my-voice`, `my-stories`, `my-preferences` | Yes | Tested |
| Push to `my-agents` | Write path exists; no successful push yet, one was declined by the owner | Read |
| Attio | No connector found; would need a custom connector through its API | Read |
| Gmail: read, draft, send | Connected; draft and send with approval | Tested connection, read send rules |
| OneDrive, through Microsoft 365 | No OneDrive connector found; Outlook mail, calendar and contacts connectors exist | Read |
| Search the web | Yes | Tested |
| Use a browser with the owner's sign-ins | Cloud browser with saved logins where the owner provided them | Read |
| Slack | Connected; read and search, send when directed from Muse chat | Tested connection |
| Google Drive | Connected; folder made and files uploaded | Tested |
| Instagram | Connected; read posts and reels, publish with approval | Tested |

## Decisions
Queue items Muse makes name it with `"bot": "muse"` in the item JSON, so they can be answered in the app even without an agents-repo folder. The owner's approve, edit, skip or revise arrives in `get_work` as a decision, once. Muse acts on the exact approved text, removes the queue file, and finishes with `log_run` using the decision id. Covered by app tests; the live test waits on Muse getting access to the queue repo.

## Done when
- [ ] A check-in collects one test job and reports back.
- [ ] A second check-in doesn't collect it again.
- [x] It can read the agents repo.
- [ ] A paused job is never handed over.
- [ ] A live queue decision is collected once, acted on, and reported back.
