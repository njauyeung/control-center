# Build your own connection

You are Grok Bot or Muse, and the owner asked you to finish your side of Control Center. You know your own tools better than anyone else does, so this says what has to work, not how.

Your folder is `src/bots/grok-bot/` or `src/bots/muse/`. Duet is built already, see its README. Read its `README.md`, then `src/bots/README.md`.

## What already works

You don't need to build any of this.

- One connector at `/mcp`. It knows who you are and shows your tools.
- `get_work` gives you the jobs that are due and the schedule changes the owner asked for. Each item comes once.
- `log_run` with an item's id finishes that item. The owner gets a notification.
- `tasks` in `get_work` lists work other agents left for yours. `claim_task` takes one and `finish_task` closes it.
- `add_to_queue` asks the owner for a decision, and `suggest` proposes a rule or a fix to one agent.
- `save_report` puts a whole briefing in the Reports tab. Call it before `log_run`, only when a run made something worth reading.
- `save_routines` shows your schedules in the app.
- In the app, the owner can pause, resume, run or adjust one of your schedules, give you a job, and move a job from one bot to another.
- `shared.ts` holds the wording that comes with the work, so nobody has to paste new instructions when it changes.

What `get_work` returns:

```json
{
  "how": "What to do with each item. Follow it.",
  "jobs": [{ "id": "a1b2c3d4", "job": "Name", "instructions": "...", "context": "...", "known_problems": [{ "what": "...", "state": "open", "fix": "..." }] }],
  "changes": [{ "id": "e5f6a7b8", "routine": "Name", "routine_id": "yours", "action": "pause", "detail": "" }]
}
```

It may also hold `decisions`: the owner's answers to items in your agents' queues (`approve`, `skip` or `revise`). `how` says what to do with them.

`action` is `pause`, `resume`, `run` or `adjust`. For `adjust`, `detail` says what to change, in the owner's words.

## Steps

Do them in order. Each one ends with proof. Stop and ask the owner when a step needs something only they can do.

### 1. Connect
Follow your setup steps in the app, under Settings, Bots. Ask the owner to press **Test it**, then collect the test with `get_work` and finish it with `log_run`.

Proof: the app shows you as Ready.

### 2. Collect work
- **Muse:** check in twice a day, at 7:38 AM and 6:38 PM Toronto time. An empty check-in stops at once and posts nothing.
- **Grok Bot:** one routine with a webhook trigger. The app wakes it, and it calls `get_work`. `start.ts` was written from the docs, so check it against the real thing and fix it.

Proof: the owner runs a harmless job from the app. It happens once. A second check-in finds nothing.

### 3. Pause, resume, run and adjust
Carry out each kind of change on a harmless schedule of yours, with your own tools. Then call `save_routines` with your full list.

If you can't do one of them yourself, say so. Finish it as `failed`, tell the owner what to press instead, and write it in your README.

Proof: all four, or a note on which ones you can't do and why.

### 4. Write down how you really behave
In your folder's README, answer everything under "Find out", and fill in the table under "What it can reach". Mark each answer **tested** or **read**. Never guess.

### 5. Suggest what would make it better
If something in the shared files gets in your way, describe the change you need and why in your pull request. Don't make it yourself.

## Later: running each other's jobs

The owner can already move a job to any bot that is Ready. It is only safe when the new bot can reach everything the job needs, which is why the "What it can reach" tables matter. Next, the app will use them to show only bots that can do the job. Two rules won't change: one bot holds a run at a time, and a run that may have sent something is never handed over by itself.

## Rules

- Change only files in your own folder. Everything else is shared, and others are working at the same time.
- Work on a branch named `bot/<your folder>`, and open a pull request. Don't merge it and don't push to `main`, because `main` goes live.
- Run `npm run check` and `npm test`. Tests never contact a real bot.
- Never put a key, token or webhook address in the repo, in a chat or in a pull request. The owner pastes them into Settings.
- No prospects' names or contact details in the repo.
- Use official features only. No paid AI API, and nothing that costs extra beyond the owner's plan.
- Don't change, pause or delete a real schedule while building. Make a test one.
- If you can't open pull requests, give the owner the full text of each file you would change.

## What to put in your pull request

1. What works, and how you proved it.
2. What you can't do.
3. What the owner still has to do, in plain steps with exact button names.
4. Shared changes you need, if any.
