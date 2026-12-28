# Muse

**Status:** can report its recurring tasks. The app can't give it work yet.

## Plan
A recurring task calls `get_work`, does what is due, and reports with `log_run`. Pausing a job means the check-in gets nothing.

## What we know
- It connects with its own key from Settings, given only through its secure prompt.
- It makes, changes and cancels recurring tasks when asked in its chat.
- No outside way to start it has turned up.

## Find out
- Can it read a private GitHub repo? Without that it can't run the agents.
- How often can a recurring task run, and how much usage does an empty check-in take?
- Does it stop to ask before each tool call when nobody is there?

## Owner decides
How often it checks in. Suggested: twice a day.

## Done when
- [ ] A check-in collects one test job and reports back.
- [ ] A second check-in doesn't collect it again.
- [ ] It can read the agents repo.
- [ ] A paused job is never handed over.
