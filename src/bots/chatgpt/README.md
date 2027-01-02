# ChatGPT

**Status:** the shared side is built. Not tried on a real account yet.

## How it works
- The owner adds `/mcp` on chatgpt.com, under Plugins, **Add custom MCP server**, with OAuth. It signs in from chatgpt.com, which is how the connector knows it. There is no key to paste.
- Nothing outside can start it, so it collects its work with `get_work` when the owner asks, or from a scheduled task.

## What we know (read, not tested)
- OpenAI's help page gives tools that change something only to Business, Enterprise and Edu plans, and reading to Pro. Its developer guide names no plans and says both work. A tool counts as reading only when it has `readOnlyHint`, which ours set.
- It asks before each tool that changes something. A choice to allow one is remembered for that conversation only.
- New tools don't appear until the owner refreshes the plugin.
- Its SharePoint app reads OneDrive for work or school. OpenAI says personal OneDrive isn't supported, so it uses this app's `onedrive_` tools.

## Find out
- Does the owner's plan let it use `log_run` and `get_work`?
- Can a scheduled task use this connector, and does it stop to ask?
- Can it read the private agents repo through its GitHub app?

## Done when
- [ ] It connects and `list_agents` answers.
- [ ] `log_run` works.
- [ ] `onedrive_list` answers, and `onedrive_write` saves a file.
- [ ] It collects one test and reports back.
