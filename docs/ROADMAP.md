# Roadmap

Each step is useful on its own. Don't start one until the step before it is in daily use.

- [x] **0.1 See and message.** Scan, health, queue, chat, breaks, dashboard, MCP server.
- [ ] **0.2 Run receipts.** Each agent calls `log_run` as its last step, so silence shows up as a missed run.
- [ ] **0.3 Act.** Mark queue items done from the dashboard. Start a Claude routine from here with its own trigger link, with the token kept in the system keychain.
- [ ] **0.4 Flow map.** Draw trigger, reads, approval and output for each agent from the scan.
- [ ] **0.5 Trends.** Keep daily usage and queue counts to show what is growing.
- [ ] **0.6 Reachable anywhere.** A small Cloudflare Worker with sign-in, for a phone view and for cloud bots to report to. Only if the computer-only version is limiting.
- [ ] **1.0 Shareable.** Setup that creates a first agent folder, sample data for a public demo page, a licence, and adapters others can add.
