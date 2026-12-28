# Duet

**Status:** its schedules show in the app, because they arrive with Claude's list. The app can't give it work yet.

## Plan
A scheduled check-in calls `get_work`, does what is due, and reports with `log_run`. Pausing a job means the check-in gets nothing.

## What we know
- It uses the Claude account's connector, so it signs in as Claude. It has to say it is Duet when it asks for work.
- No outside way to start it has turned up.
- Its schedules carry a `hearth_channel_id`, and post in one channel each.

## Find out
- Can every channel use the connector, or only some?
- Can one check-in start work in another channel, or does each channel need its own?
- How much usage does an empty check-in take?

## Owner decides
How often it checks in. Suggested: twice a day.

## Done when
- [ ] A check-in collects one test job and reports back.
- [ ] A second check-in doesn't collect it again.
- [ ] A paused job is never handed over.
