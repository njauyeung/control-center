# Working on this repo

- Read `docs/ARCHITECTURE.md` first. Its rules are the bar for every change.
- Working on one bot? Read `src/bots/README.md`, then stay in that bot's folder. If you are that bot, follow `src/bots/BUILD.md`.
- Run `npm run check` and `npm test` before each commit. Tests use stand-ins and never contact a bot.
- Pushing to `main` puts the change live.
- Never commit keys, prospects' names or contact details. Use made-up data in tests.
- Database changes must keep existing data: add tables or columns, don't rename them.
- Text people see is plain and short, and says what to do next.
- Never make a feature depend on a tool bots don't have yet. See rule 8 in `docs/ARCHITECTURE.md`.
