# Architecture

```
agent repos (files)      vendor command-line tools      bots, over MCP
        |                          |                          |
     scan.py                 adapters/*.py                  mcp.py
        \__________________________|__________________________/
                                core.py  <->  store.py (SQLite, home folder)
                               /       \
                           cli.py     server.py + web/index.html
```

## Rules that keep it cheap to maintain

1. **Vendor details stay in one file each.** Only `adapters/claude.py` knows Claude's options. When a vendor changes something, that one file changes.
2. **Use the vendor's own signed-in tool.** No copied cookies, private web addresses or shared logins. Those break often and can put an account at risk.
3. **When unsure about billing, refuse.** See `guard.py` and each adapter's `check`.
4. **Files are the source of truth for agents.** The scan reads them fresh, so there is no second copy to keep in step.
5. **Private things live in the home folder.** The repo must always be safe to share.
6. **No required packages.** Only the MCP server uses one, and it is optional.

## Add a bot

- **It has a command-line tool:** add `adapters/<name>.py` with a `CommandAdapter`. Write `check` and `send`, and `usage` if it reports limits. List its paid keys in `guard.py` and add it to `ADAPTERS`.
- **It has none:** add a `[bots.<name>]` block to your settings with `adapter = "link"`. No code needed.

## What each direction uses

| Direction | How |
|---|---|
| You to a bot | The vendor's command-line tool |
| A bot to Control Center | MCP. The bot calls us; we can't call it |
| Agent files to Control Center | Read from disk |
