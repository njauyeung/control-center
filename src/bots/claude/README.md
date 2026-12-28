# Claude

**Status:** built. The owner is running the setup test.

- `index.ts`: name, tools and sign-in.
- `start.ts`: starts a run, the saved instructions, and the setup test.

## How it works
One saved task on claude.ai, "Control Center inbox", has an API trigger. The app sends it the job, and it hands the work to Opus, Sonnet or Haiku. It reports back with `log_run`.

## Known limits
- Claude has no outside way to pause, edit or list tasks, so the app keeps the schedule.
- The trigger is a preview feature. Its version is a header in `start.ts`.
- 30 starts an hour per task. Every accepted start makes a new run, so nothing is retried.
- Claude can keep an old tool list for a few hours after tools change here.
- When `RUNNER_PROMPT` changes, raise `RUNNER_VERSION`. The app then asks for the new text and a new test.

## Done when
- [ ] The setup test passes and lists `my-agents` and `market-research`.
- [ ] One moved job runs on time and reports back.
- [ ] Paused, it doesn't run.
