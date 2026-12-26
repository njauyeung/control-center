# Working on this repo

- Read `docs/ARCHITECTURE.md` first. Its rules are the bar for every change.
- Run `python -m unittest discover -s tests` before each commit. Tests never contact a bot.
- Never add a path that could bill per use: no `--bare` for Claude, no API keys, no direct vendor API calls.
- Never commit settings, databases, tokens, prospects' names or contact details. Use made-up data in tests.
- Text people see is plain and short, and says what to do next.
