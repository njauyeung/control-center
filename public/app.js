const $ = (id) => document.getElementById(id), $main = $("main"), $nav = document.querySelector("nav");
let S, bot, poll, draft = {}, about = {};
const q = { text: "", agent: "", rag: "" };

const el = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "class") e.className = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (typeof v === "boolean") e[k] = v;
    else if (v != null) e.setAttribute(k, v);
  }
  e.append(...kids.flat(3).filter((k) => k != null && k !== false && k !== ""));
  return e;
};
async function api(path, body) {
  let r;
  try { r = await fetch("/api/" + path, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}); }
  catch { throw Error("You're offline. Check your connection and try again."); }
  const d = await r.json().catch(() => ({ error: "The app had a problem. Try again." }));
  if (d.signIn) { gate(d.setPassword); throw Object.assign(Error(d.error), { gate: true }); }
  if (!r.ok) throw Error(d.error);
  return d;
}
const say = (t) => { $("toast").textContent = t; $("toast").classList.add("on"); clearTimeout(say.t); say.t = setTimeout(() => $("toast").classList.remove("on"), 3200); };
/** Runs an action from a button, shows it is working, and says plainly if it failed. */
const act = (work, done) => async (e) => {
  e?.preventDefault?.();
  const b = e?.currentTarget?.tagName === "FORM" ? e.currentTarget.querySelector("button:not([type=button])") : e?.currentTarget;
  if (b) b.disabled = true;
  try { await work(); if (done) say(done); } catch (x) { if (!x.gate) say(x.message); }
  if (b) b.disabled = false;
};
const when = (t) => (t ? new Date(t).toLocaleString([], { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "");
const n = (c, w) => `${c.toLocaleString()} ${w}${c === 1 ? "" : "s"}`;
const web = (u) => /^https?:\/\//.test(u || ""), B = (id) => S.bots.find((b) => b.id === id), name = (id) => B(id)?.name || id;
const ready = (b) => (b.kind === "pickup" ? !!b.seen : b.kind !== "open" && b.connected);
const dot = (c) => el("span", { class: "dot " + c, "aria-hidden": "true" });
const head = (t, sub, ...right) => el("div", { class: "hd" }, el("div", {}, el("h1", {}, t), sub && el("p", { class: "m" }, sub)), right);
const link = (u, t) => el("a", { class: "btn", href: u, target: "_blank", rel: "noreferrer" }, t);
const copy = (t, label) => el("button", { class: "btn", type: "button", onclick: act(() => navigator.clipboard.writeText(t), "Copied") }, label);
const LV = { fix: "red", look: "amber", save: "green" };
const finding = (f) => el("div", { class: "row" }, el("h3", {}, dot(LV[f.level]), f.title), el("p", { class: "m s" }, f.detail));
const field = (label, props) => el("label", { class: "s" }, label, el("input", props));

/** Asks a bot to do something to a routine. Each one is a real run, so it is always confirmed. */
const ask = (text, note, to = "claude") => act(async () => { if (!confirm(`${note} This uses a little of your ${name(to)} plan.`)) return; await api("send", { bot: to, text }); bot = to; go("bots"); });
/** Claude and Duet schedules are changed by a task that checks in, so a change waits for it. */
const waits = (id) => id === "claude" || id === "duet";
function changer(r) {
  const c = S.changes.findLast((x) => x.routine === r.id), what = el("input", { "aria-label": `Change ${r.name}`, placeholder: "Change it, for example: run at 8:00 AM", style: "max-width:360px" });
  const ask = (action, done) => act(async () => { await api("schedule", { id: r.id, action, detail: what.value }); await load(); }, done);
  const open = c && ["waiting", "sent"].includes(c.status);
  return [c && el("p", { class: "s" }, dot(open || c.status !== "done" ? "amber" : "green"), open ? `${c.status === "sent" ? "Being changed now" : "Waiting for the next schedule check"}: ${c.text.replace(/ \(trig_\w+\)/, "")}` : c.reply),
    el("form", { class: "bar", onsubmit: ask("change", "Request saved") }, what, el("button", { class: "btn" }, "Request")),
    el("div", { class: "bar" }, el("button", { class: "btn", onclick: ask(r.enabled ? "pause" : "resume", "Request saved") }, r.enabled ? "Pause" : "Resume"), c?.status === "waiting" && el("button", { class: "btn", onclick: ask("cancel", "Request canceled") }, "Cancel request"), link("https://claude.ai/scheduled-task", "Do it now in Claude"))];
}

const installed = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
const iphone = /iPhone|iPad/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

const V = {
  overview() {
    const fix = S.findings.filter((f) => f.level === "fix"), rest = S.findings.length - fix.length, open = S.queue.filter((i) => !i.hidden);
    const steps = [["Connect your agents repo", S.repo, "repo"], ["Let Claude report to this app", S.bridged, "connector"], ["Let this app start Claude", B("claude")?.connected, "bot-claude"], ["Turn on phone notifications", S.phones, "alerts"]];
    const left = steps.filter((s) => !s[1]).length;
    const out = [head(!S.repo ? "Welcome" : fix.length ? `${n(fix.length, "thing")} to fix` : "Nothing is broken", S.repo && `${n(open.length, "item")} waiting for you, ${open.filter((i) => i.rag === "red").length} urgent. Read ${when(S.scanned)}.`,
      S.repo && el("button", { class: "btn", onclick: act(async () => { await api("refresh", {}); await load(); }, "Up to date") }, "Refresh"))];
    if (left) out.push(el("div", { class: "todo" }, el("h3", {}, `Finish setting up: ${n(left, "step")} left`), el("ul", {}, steps.map(([t, ok, id]) => el("li", {}, el("span", { class: ok ? "done" : "" }, t), !ok && el("button", { class: "btn", onclick: () => { go("settings"); $(id)?.scrollIntoView({ behavior: "smooth" }); if ($(id)?.tagName === "DETAILS") $(id).open = true; } }, "Set up"))))));
    out.push(...fix.map(finding));
    if (rest) out.push(el("button", { class: "btn", style: "margin-top:12px", onclick: () => go("health") }, `See ${rest} more to look at`));
    if (!S.repo) return out;
    out.push(el("h2", {}, "Routines"));
    if (!S.routines.length) out.push(el("p", { class: "m", style: "margin-bottom:12px" }, "Not loaded yet. They appear after the first schedule check."));
    for (const r of [...S.routines].sort((a, b) => a.bot.localeCompare(b.bot))) {
      const to = r.bot, can = !waits(to) && B(to) && ready(B(to)), bad = r.lastStatus && !["succeeded", "ok", "running"].includes(r.lastStatus);
      out.push(el("details", {}, el("summary", {}, el("div", { class: "row r-r" + (r.enabled ? "" : " off") }, el("h3", {}, dot(!r.enabled ? "" : bad ? "red" : "green"), r.name), el("span", { class: "m" }, name(r.bot) + (r.owner ? ` · ${r.owner}` : "")), el("span", {}, r.schedule), el("span", { class: "m s" }, !r.enabled ? "Paused" : r.lastRun ? `Last ran ${when(r.lastRun)}` : "Not run yet"))),
        el("div", { class: "in" }, r.nextRun && r.enabled && el("p", { class: "m s" }, `Next run ${when(r.nextRun)}`), r.apps.length ? el("p", { class: "m s" }, `Can reach ${r.apps.join(", ")}`) : null,
          waits(to) ? changer(r) : null,
          can ? el("div", { class: "bar" }, el("button", { class: "btn", onclick: ask(`Run the routine "${r.name}" now.`, `Run ${r.name} now?`, to) }, "Run now"), el("button", { class: "btn", onclick: ask(`${r.enabled ? "Pause" : "Resume"} the routine "${r.name}", then refresh my routine list.`, `${r.enabled ? "Pause" : "Resume"} ${r.name}?`, to) }, r.enabled ? "Pause" : "Resume")) : null)));
    }
    if (S.routines.length) out.push(el("div", { class: "bar", style: "margin-top:12px" }, B("grok-bot")?.connected && el("button", { class: "btn", onclick: ask("Refresh my routine list: call save_routines with every routine you have, including paused ones.", "Refresh Grok Bot’s list?", "grok-bot") }, "Refresh Grok Bot"), S.routinesSeen && el("span", { class: "m s" }, `Claude and Duet as of ${when(S.routinesSeen)}`)));
    const listed = new Set(S.routines.map((r) => r.bot)), other = S.agents.filter((a) => !["duet", "claude"].includes(a.bot) && !S.routines.some((r) => r.bot === a.bot && a.runs.includes(r.name)));
    if (other.length) out.push(el("h2", {}, "Scheduled in other apps"), el("p", { class: "m s", style: "margin-bottom:8px" }, listed.has("grok-bot") ? "From your agents’ notes. Grok Bot hasn’t reported these." : "From your agents’ notes. They move up to Routines once Grok Bot reports its list."), ...other.map((a) => el("div", { class: "row r-r" }, el("h3", {}, a.name), el("span", { class: "m" }, name(a.bot)), el("span", {}, a.runs || "Not stated"))));
    if (S.runs.length) out.push(el("h2", {}, "Latest runs"), ...S.runs.slice(0, 8).map((r) => el("div", { class: "row r-r" }, el("h3", {}, dot({ ok: "green", failed: "red", waiting: "amber" }[r.status]), r.agent), el("span", { class: "m" }, r.status), el("span", {}, r.summary), el("span", { class: "m s" }, when(r.at)))));
    return out;
  },

  queue() {
    const box = el("div"), draw = () => {
      const t = q.text.toLowerCase(), hit = S.queue.filter((i) => (q.rag === "hidden" ? i.hidden : !i.hidden && (!q.rag || i.rag === q.rag)) && (!q.agent || i.agent === q.agent) && (!t || (i.title + i.reason + i.action + i.agent).toLowerCase().includes(t)));
      box.replaceChildren(el("p", { class: "m s", style: "margin:16px 0 8px" }, hit.length > 60 ? `Showing 60 of ${hit.length}` : n(hit.length, "item")), ...hit.slice(0, 60).map((i) => el("details", {},
        el("summary", {}, el("h3", {}, dot(i.rag), i.title), el("p", { class: "m s" }, [i.agent, i.added && `added ${i.added.slice(0, 10)}`, i.reason].filter(Boolean).join(" · "))),
        el("div", { class: "in" }, i.action && el("p", {}, i.action), i.draft && el("pre", {}, i.draft), el("div", { class: "bar" }, web(i.link) && link(i.link, "Open"), i.draft && copy(i.draft, "Copy draft"),
          el("button", { class: "btn", onclick: () => { const a = S.agents.find((x) => x.name === i.agent), to = a && B(a.bot) && ready(B(a.bot)) ? a.bot : "claude"; bot = to; about[to] = i.agent; draft[to] = `About "${i.title}" (${i.id}): `; go("bots"); $("box")?.focus(); } }, "Send a note"),
          el("button", { class: "btn", onclick: act(async () => { await api("hide", { agent: i.agent, id: i.id, on: !i.hidden }); i.hidden = !i.hidden; draw(); }) }, i.hidden ? "Show again" : "Hide here"))))));
    };
    const pick = (k, label, opts) => el("select", { "aria-label": label, onchange: (e) => { q[k] = e.target.value; draw(); } }, el("option", { value: "" }, label), opts.map(([v, t]) => el("option", { value: v, selected: q[k] === v }, t)));
    draw();
    return [head("Queue", "Everything waiting for you, most urgent first."), el("div", { class: "bar" }, el("input", { type: "search", "aria-label": "Search the queue", placeholder: "Search the queue", value: q.text, style: "max-width:340px", oninput: (e) => { q.text = e.target.value; draw(); } }),
      pick("agent", "All agents", [...new Set(S.queue.map((i) => i.agent))].sort().map((a) => [a, a])), pick("rag", "Any status", [["red", "Red"], ["amber", "Amber"], ["green", "Green"], ["hidden", "Hidden"]])), box];
  },

  bots() {
    const b = B(bot) ?? S.bots.find(ready) ?? S.bots[0]; bot = b.id;
    const chat = el("div", { class: "chat", "aria-live": "polite" }), can = ready(b), mine = S.agents.filter((a) => a.bot === b.id || b.id === "claude");
    const state = (c) => ({ sent: Date.now() - Date.parse(c.at) > 30 * 6e4 ? "No reply yet. It may still be working, or it didn't report back." : "Working on it…", waiting: `Waiting for ${b.name} to pick it up` })[c.status];
    const bubble = (c) => [el("div", { class: "msg you" }, c.agent && el("span", { class: "m s" }, `${c.agent}\n`), c.text), c.reply ? el("div", { class: "msg" + (c.status === "failed" ? " err" : "") }, c.status === "needs_you" && el("p", { class: "s", style: "font-weight:600" }, dot("amber"), "Needs your OK"), c.reply) : el("p", { class: "m s" }, state(c)), web(c.watch) && el("a", { class: "m s", href: c.watch, target: "_blank", rel: "noreferrer" }, "See the full run")];
    let seen = "";
    const pull = async () => {
      const ms = await api("messages?bot=" + encodeURIComponent(b.id)), sig = JSON.stringify(ms.map((m) => [m.id, m.status, m.reply]));
      if (sig === seen) return; seen = sig;
      chat.replaceChildren(...ms.flatMap(bubble).flat().filter(Boolean));
      const last = ms.at(-1);
      ok.hidden = last?.status !== "needs_you";
      if (last && seen) scrollTo(0, document.body.scrollHeight);
    };
    const send = async (text) => { await api("send", { bot: b.id, agent: about[b.id] || "", text }); draft[b.id] = box.value = ""; await pull(); };
    const ok = el("div", { class: "bar", style: "margin-bottom:12px", hidden: true }, el("button", { class: "btn pri", onclick: act(() => send("Yes, go ahead with exactly what you described.")) }, "Approve"), el("button", { class: "btn", onclick: act(() => send("No, don't do that.")) }, "Don't"));
    const box = el("textarea", { id: "box", rows: "3", "aria-label": `Message ${b.name}`, placeholder: `Message ${b.name}`, oninput: (e) => (draft[b.id] = e.target.value) }); box.value = draft[b.id] || "";
    if (can) { pull().catch(() => {}); poll = setInterval(() => document.hidden || pull().catch(() => {}), 5000); }
    const note = { claude: "Starts a Claude run in the cloud and brings the answer back here. Counts toward your plan’s limits.", webhook: "Wakes its routine. Counts toward that app’s plan.", pickup: b.seen ? `${b.name} picks messages up when it next checks in, so replies aren’t instant. Last checked in ${when(b.seen)}.` : `${b.name} hasn’t checked in yet.`, open: `${b.name} can’t take messages from here. Copy yours, then open it.` }[b.kind];
    return [head("Bots"), el("div", { class: "bots" }, el("div", { class: "tabs" }, S.bots.map((x) => el("button", { class: "pick", "aria-pressed": String(x.id === b.id), onclick: () => { bot = x.id; go("bots"); } }, el("h3", {}, dot(S.waiting.includes(x.id) ? "amber" : ready(x) ? "green" : ""), x.name), el("span", { class: "m s" }, x.kind === "open" ? "Copy and open" : x.kind === "pickup" ? (x.seen ? "Checks in" : "Not set up") : x.connected ? "Connected" : "Not connected")))),
      el("div", {}, el("p", { class: "m s", style: "margin-bottom:16px" }, note), chat, ok,
        !can && b.kind !== "open" ? el("button", { class: "btn pri", onclick: () => { go("settings"); const d = $("bot-" + b.id); if (d) { d.open = true; d.scrollIntoView(); } } }, `Set up ${b.name}`)
          : [box, el("div", { class: "bar", style: "margin-top:10px" }, can ? el("button", { class: "btn pri", onclick: act(() => send(box.value)) }, "Send") : [el("button", { class: "btn pri", onclick: act(() => navigator.clipboard.writeText(box.value), "Copied") }, "Copy message"), web(b.home) && link(b.home, `Open ${b.name}`)],
            can && mine.length ? el("select", { "aria-label": "Which agent it is about", onchange: (e) => (about[b.id] = e.target.value) }, el("option", { value: "" }, "No agent"), mine.map((a) => el("option", { value: a.name, selected: about[b.id] === a.name }, a.name))) : null,
            can && el("button", { class: "btn", onclick: act(async () => { await api("new-chat", { bot: b.id }); await pull(); }) }, "New chat"))]))];
  },

  agents() {
    if (!S.agents.length) return [head("Agents and memory", "Connect your agents repo in Settings to see them.")];
    return [head("Agents and memory", "What each agent is, when it runs, and every file, app and repo its instructions point to."), ...S.agents.map((a) => {
      const by = {}; for (const r of a.reads) (by[r.category] ??= []).push(r);
      return el("details", { id: "agent-" + a.name }, el("summary", {}, el("div", { class: "row r-a" }, el("h3", {}, a.name), el("span", { class: "m" }, name(a.bot)), el("span", {}, a.runs || "No schedule stated"), el("span", { class: "m s num" }, `${a.queue} open`))),
        el("div", { class: "in" }, el("p", {}, a.description), el("p", { class: "m s" }, `Main instructions: ${n(a.words, "word")}, read on every run.`), Object.entries(by).map(([c, rs]) => el("div", { class: "cat" }, el("span", { class: "m" }, c), el("ul", {}, rs.map((r) => el("li", {}, r.name.replace(`agents/${a.name}/`, ""), r.words ? el("span", { class: "m s" }, `  ${n(r.words, "word")}`) : null))))), a.missing.length ? el("p", { class: "err" }, `Named but not found: ${a.missing.join(", ")}`) : null));
    })];
  },

  health() {
    const what = el("input", { "aria-label": "What broke", placeholder: "What broke?", style: "max-width:440px" }), save = (p, b, t) => act(async () => { await api(p, b()); await load(); }, t);
    return [head("Health", "What needs attention, and what broke and whether the fix held."), ...S.findings.map(finding), !S.findings.length && el("p", { class: "m" }, "Nothing needs you."),
      el("h2", {}, "Breaks and fixes"), el("form", { class: "bar", style: "margin-bottom:14px", onsubmit: save("break", () => ({ what: what.value }), "Recorded") }, what, el("button", { class: "btn" }, "Record")),
      ...S.breaks.map((b) => {
        const fix = el("input", { "aria-label": `What fixed: ${b.what}`, placeholder: "What fixed it?", style: "max-width:340px" });
        return el("div", { class: "row" }, el("h3", {}, dot(b.state === "fix holding" ? "green" : "red"), b.what), el("p", { class: "m s" }, `${b.state[0].toUpperCase() + b.state.slice(1)}. ${b.fix ? `Fix: ${b.fix}` : `Since ${when(b.opened)}`}`),
          b.state === "fix holding" ? el("div", {}, el("button", { class: "btn", onclick: save("reopen", () => ({ id: b.id }), "Reopened") }, "It came back")) : el("form", { class: "bar", onsubmit: save("fix", () => ({ id: b.id, fix: fix.value }), "Saved") }, fix, el("button", { class: "btn" }, "Mark fixed")));
      })];
  },

  settings() {
    const val = (f, k) => f.elements[k].value, form = (path, build, done, ...kids) => { const f = el("form", { class: "in", style: "padding-left:0", onsubmit: (e) => act(async () => { await api(path, build(f)); await load(); }, done)(e) }, ...kids); return f; };
    const mcp = location.origin + "/mcp", A = { replies: "When a bot replies or needs your OK", problems: "When something breaks", queue: "When something urgent joins the queue" };
    const blurb = { claude: "Not connected", webhook: "Not connected", pickup: "Not set up", open: "Copy and open" };
    const b_claude = () => B("claude")?.connected;
    const way = ([t, d], ok) => el("div", {}, el("h3", {}, dot(ok ? "green" : "amber"), t), el("p", { class: "m s", style: "margin-left:16px" }, d));
    const ways = (a, ok1, b, ok2) => el("div", { class: "ways" }, way(a, ok1), way(b, ok2));
    const step = (t, text, ...more) => el("li", {}, t, text && el("pre", { style: "margin:8px 0" }, text.replace("{url}", mcp)), el("div", { class: "bar", style: "margin:8px 0" }, text && copy(text.replace("{url}", mcp), "Copy message"), more));
    /** A key is shown once, right here, and never again. */
    const keyPart = (b) => {
      const box = el("div", { style: "margin:8px 0" }), idle = () => box.replaceChildren(el("div", { class: "bar" }, el("button", { class: "btn pri", type: "button", onclick: act(async () => {
        if (b.hasKey && !confirm(`Replace ${b.name}’s key? The old one stops working right away.`)) return;
        const { key } = await api("key", { id: b.id });
        b.hasKey = true;
        box.replaceChildren(el("pre", { style: "margin-bottom:8px" }, key), el("div", { class: "bar" }, copy(key, "Copy key"), el("span", { class: "m s" }, `Shown once. Paste it only into ${b.name}’s secure prompt.`)));
      }) }, b.hasKey ? "Replace key" : "Make a key"), b.hasKey && el("span", { class: "m s" }, "A key is active."), b.hasKey && el("button", { class: "btn", type: "button", onclick: act(async () => { await api("key-drop", { id: b.id }); b.hasKey = false; idle(); }, "Key removed") }, "Remove key")));
      idle(); return box;
    };
    const has = (id) => S.routines.some((r) => r.bot === id), T = S.setup;
    const talk = (b) => ["You can send it messages", b.seen ? `Working. It last checked in ${when(b.seen)}.` : "Not yet. It hasn’t checked in."];
    const guide = {
      duet: (b) => [el("p", {}, "Duet uses the connector you added to Claude, so there is no link or key."),
        ways(["You can see and change its schedules", has("duet") ? "Working. They’re on Overview. Changes happen at the next schedule check." : "They load at the first schedule check."], has("duet"), talk(b), b.seen),
        el("ol", { class: "steps" }, step("To message Duet from here, send it this once.", T.duet.listen, link(b.home, "Open Duet")))],
      muse: (b) => [el("p", {}, "Muse signs in with a key and checks for messages every few hours."),
        ways(["You can see its schedules", has("muse") ? "Working. They’re on Overview." : "Not yet. Muse reports them at its first check-in."], has("muse"), talk(b), b.seen),
        el("ol", { class: "steps" }, el("li", {}, "Make a key and copy it.", keyPart(b)), step("Send Muse this. When its secure prompt opens, paste the key there, never in the chat.", T.muse.connect, link(b.home, "Open Muse")), step("Then send it this. It sets up the check-ins and reports its schedules.", T.muse.listen)),
        el("p", { class: "m s" }, "If Muse asks you to approve every check-in, allow this connector in its permission settings. Each check-in uses a little of your Muse allowance.")],
    };
    const how = {
      claude: () => [
        ways(S.bridged ? ["Claude can report to you", "Working. This is the connector you already added."] : ["Claude can report to you", "Not yet. Add the connector above first."], S.bridged,
          b_claude() ? ["You can send things to Claude", "Working."] : ["You can send things to Claude", "Not yet. The connector only lets Claude call this app. To start Claude from here, this app needs a private link to one scheduled task."], b_claude()),
        el("p", {}, "You set this up once. It lets you message Claude and get answers back here."),
        el("ol", { class: "steps" },
          el("li", {}, "Copy the instructions, then open Claude’s scheduled tasks.", el("div", { class: "bar", style: "margin:8px 0" }, copy(S.inboxPrompt, "Copy instructions"), link("https://claude.ai/code/routines", "Open scheduled tasks"))),
          el("li", {}, "Choose New task. If it asks, pick Cloud or Set up manually."),
          el("li", {}, "Name it Control Center inbox and paste the instructions as the prompt."),
          el("li", {}, "Under Trigger, choose API. Don’t add a schedule: it should only run when you send something."),
          el("li", {}, `Under Repository, pick ${S.repo || "your agents repo"}.`),
          el("li", {}, "Under Advanced settings, open Connectors. Keep your Control Center connector. Remove any app you don’t want it to use."),
          el("li", {}, "Choose Create. Copy the token right away, because it is shown only once, and paste it below."),
          el("li", {}, "Open the task’s menu, choose Edit, and copy the Fire URL from the API trigger. Paste it below and choose Connect.")),
        el("p", { class: "m s" }, "Each message is one Claude run on your plan. To be sure you never pay extra, keep usage credits off in Claude’s usage settings.")],
      webhook: (b) => b.id !== "grok-bot" ? [el("p", {}, "Paste the webhook this bot gives you. Add the connector to it too, so it can reply.")] : [
        ways(["You can see its schedules", has("grok-bot") ? "Working. They’re on Overview." : "Not yet. Do steps 1 and 2."], has("grok-bot"), ["You can send it messages", b.connected ? "Working." : "Not yet. Do steps 3 and 4."], b.connected),
        el("ol", { class: "steps" }, step("In the Grok bot you want to connect, send this. Press Connect on its card, then sign in with your Control Center password. The page will name cursor.com, which runs Grok Bot’s sign-in.", T["grok-bot"].connect, link(b.home, "Open Grok Bot")),
          step("Send it this, so its schedules show up here.", T["grok-bot"].report), step("Send it this, so it can receive your messages.", T["grok-bot"].listen), el("li", {}, "Open that routine, copy its webhook URL and key, and paste them below.")),
        el("p", { class: "m s" }, "Schedules belong to each Grok bot. Repeat steps 1 and 2 in every bot whose schedules you want to see. Messages go to the one whose webhook you paste.")],
    };
    return [head("Settings", null, el("button", { class: "btn", onclick: act(async () => { await api("sign-out", {}); gate(); }) }, "Sign out")),
      el("section", { id: "repo" }, el("h2", {}, "Agents repo"), el("p", { class: "m s" }, S.repo ? `Reading ${S.repo} every 30 minutes.` : "Where your agents’ instructions and queues live. It is only ever read."),
        form("repo", (f) => ({ repo: val(f, "repo"), token: val(f, "token") }), "Connected", field("Repo", { name: "repo", value: S.repo, placeholder: "owner/my-agents", required: true, autocapitalize: "off" }), field("GitHub token, read-only", { name: "token", type: "password", autocomplete: "off", placeholder: S.repo ? "Saved. Paste a new one to replace it." : "github_pat_…" }),
          el("div", { class: "bar" }, el("button", { class: "btn pri" }, S.repo ? "Save" : "Connect"), link("https://github.com/settings/personal-access-tokens/new", "Make a token")), el("p", { class: "m s" }, "On GitHub, choose Only select repositories, pick your agents repo, then give Contents read-only access."))),
      el("section", { id: "connector" }, el("h2", {}, "Connector"), el("p", { class: "m s" }, S.bridged ? `Last used ${when(S.bridged)}.` : "Lets your bots pick up messages and reply. In Claude, add a custom connector with this address, then sign in with your Control Center password."), el("pre", { style: "margin:12px 0" }, mcp), el("div", { class: "bar" }, copy(mcp, "Copy address"), link("https://claude.ai/customize/connectors", "Open Claude’s connectors"))),
      el("section", {}, el("h2", {}, "Bots"), S.bots.map((b) => el("details", { id: "bot-" + b.id }, el("summary", {}, el("div", { class: "row", style: "grid-template-columns:1fr auto!important" }, el("h3", {}, dot(ready(b) ? "green" : ""), b.name), el("span", { class: "m s" }, ready(b) ? "Connected" : b.kind !== "claude" && has(b.id) ? "Schedules only" : blurb[b.kind]))),
        how[b.kind] ? form("bot-connect", (f) => ({ id: b.id, url: val(f, "url"), key: val(f, "key") }), `${b.name} connected`, ...how[b.kind](b), field(b.kind === "claude" ? "Fire URL" : "Webhook URL", { name: "url", type: "url", required: true, autocomplete: "off" }), field(b.kind === "claude" ? "Token" : "Key", { name: "key", type: "password", required: true, autocomplete: "off" }),
          el("div", { class: "bar" }, el("button", { class: "btn pri" }, b.connected ? "Replace" : "Connect"), b.connected && el("button", { class: "btn", type: "button", onclick: act(async () => { await api("bot-disconnect", { id: b.id }); await load(); }, "Disconnected") }, "Disconnect")))
          : el("div", { class: "in", style: "padding-left:0" }, guide[b.id] ? guide[b.id](b) : b.kind === "pickup" ? [el("p", {}, `Add the connector to ${b.name}, or give it a key. Then ask it to call get_messages with bot “${b.id}” on a schedule and answer with reply.`), keyPart(b)] : el("p", { class: "m s" }, `${b.name} can’t take messages from here, so you copy them and open the app.`)),
        !["claude", "duet", "grok-bot", "muse"].includes(b.id) && el("button", { class: "btn", style: "margin-bottom:16px", onclick: act(async () => { if (confirm(`Remove ${b.name}?`)) { await api("bot-remove", { id: b.id }); await load(); } }) }, `Remove ${b.name}`))),
        el("details", {}, el("summary", {}, el("h3", { class: "m" }, "Add another bot")), form("bot-add", (f) => ({ name: val(f, "name"), kind: val(f, "kind"), home: val(f, "home") }), "Added", field("Name", { name: "name", required: true }), el("label", { class: "s" }, "How it takes messages", el("select", { name: "kind" }, el("option", { value: "webhook" }, "A webhook"), el("option", { value: "pickup" }, "It checks in through the connector"), el("option", { value: "open" }, "It can’t. I copy and open it"))), field("Web address, optional", { name: "home", type: "url", placeholder: "https://" }), el("button", { class: "btn pri" }, "Add")))),
      el("section", { id: "alerts" }, el("h2", {}, "Notifications"), phonePart(), Object.entries(A).map(([k, t]) => el("div", { class: "set" }, el("span", {}, t), el("button", { class: "sw", role: "switch", "aria-checked": String(S.alerts[k]), "aria-label": t, onclick: act(async () => { await api("alert", { kind: k, on: !S.alerts[k] }); await load(); }) })))),
    ];
  },
};

function phonePart() {
  const box = el("div", { style: "margin-bottom:14px" });
  if (iphone && !installed) { box.append(el("p", {}, "First add this app to your Home Screen: tap Share, then Add to Home Screen. Open it from there and come back to this page.")); return box; }
  if (!("PushManager" in window) || !("serviceWorker" in navigator)) { box.append(el("p", { class: "m" }, "This browser can’t show notifications.")); return box; }
  (async () => {
    const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
    box.append(sub ? el("div", { class: "bar" }, el("span", { class: "m" }, "On for this device."), el("button", { class: "btn", onclick: act(async () => { await api("phone-remove", { endpoint: sub.endpoint }); await sub.unsubscribe(); await load(); }, "Turned off") }, "Turn off"))
      : el("button", { class: "btn pri", onclick: act(async () => {
        if ((await Notification.requestPermission()) !== "granted") throw Error("Notifications are blocked. Allow them for this site in your device’s settings.");
        const { key } = await api("push-key"), raw = Uint8Array.from(atob(key.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
        const s = await (await navigator.serviceWorker.ready).pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: raw });
        await api("phone-add", { endpoint: s.endpoint }); await load();
      }, "You’ll get a test notification now") }, "Turn on for this device"));
  })();
  return box;
}

// Search: the icon melts into a field and the categories bud off it.
const CATS = ["Routines", "Queue", "Agents", "Files", "Problems"], goo = $("goo"), si = $("si");
let on = false, cat = "", hits = [];
goo.innerHTML = "<i></i>".repeat(CATS.length + 1);
$("sc").append(...CATS.map((c) => el("button", { class: "ct", onclick: () => { cat = cat === c ? "" : c; find(); si.focus(); } }, c)));
function lay() {
  const o = $("find").getBoundingClientRect(), W = innerWidth, blobs = [...goo.children], put = (e, x, y, w, h) => Object.assign(e.style, { left: x + "px", top: y + "px", width: w + "px", height: h + "px" });
  if (!on) return blobs.forEach((e) => put(e, o.left, o.top, o.width, o.height));
  const w = Math.min(600, W - 28), top = 14 + (parseInt(getComputedStyle($main).paddingTop) > 28 ? 40 : 0); put(blobs[0], 14, top, w, 54); put(si, 14, top, w, 54);
  let x = 16, y = top + 62;
  [...$("sc").children].forEach((e, i) => { const cw = e.textContent.length * 8.2 + 30; if (x + cw > W - 14) { x = 16; y += 50; } put(blobs[i + 1], x, y, cw, 42); put(e, x, y, cw, 42); x += cw + 10; });
  Object.assign($("res").style, { left: "14px", top: y + 58 + "px", width: w + "px" });
}
function spot(to) {
  if (to === on || !S) return;
  if (to) { lay(); void goo.offsetWidth; on = true; $("sp").inert = false; $("sp").classList.add("on"); lay(); find(); si.focus(); }
  else { on = false; lay(); $("res").classList.remove("on"); $("sp").inert = true; setTimeout(() => on || $("sp").classList.remove("on"), 260); si.value = ""; cat = ""; $("find").focus({ preventScroll: true }); }
}
function find() {
  const t = si.value.trim().toLowerCase();
  [...$("sc").children].forEach((b) => b.setAttribute("aria-pressed", String(b.textContent === cat)));
  if (!t && !cat) { hits = []; return $("res").classList.remove("on"); }
  const agent = (a) => { go("agents"); const d = $("agent-" + a); if (d) { d.open = true; d.scrollIntoView(); } };
  const all = {
    Routines: () => S.routines.map((r) => [r.name, name(r.bot), () => go("overview")]),
    Queue: () => S.queue.map((i) => [i.title, i.agent, () => { Object.assign(q, { text: i.title, agent: "", rag: i.hidden ? "hidden" : "" }); go("queue"); }]),
    Agents: () => S.agents.map((a) => [a.name, name(a.bot), () => agent(a.name)]),
    Files: () => S.agents.flatMap((a) => a.reads.map((r) => [r.name, a.name, () => agent(a.name)])),
    Problems: () => S.findings.map((f) => [f.title, f.level === "fix" ? "To fix" : "To look at", () => go("health")]),
  };
  hits = (cat ? [cat] : CATS).flatMap((c) => all[c]()).filter((h) => (h[0] + " " + h[1]).toLowerCase().includes(t)).slice(0, cat ? 40 : 9);
  $("res").replaceChildren(...(hits.length ? hits.map((h) => el("button", { onclick: () => { spot(false); h[2](); } }, el("span", {}, h[0]), el("span", { class: "m s" }, h[1]))) : [el("p", { class: "m", style: "padding:10px 12px" }, "No matches. Try fewer letters.")]));
  $("res").classList.add("on");
}
$("find").onclick = () => spot(true); si.oninput = find; si.onkeydown = (e) => { if (e.key === "Enter" && hits[0]) { e.preventDefault(); const h = hits[0]; spot(false); h[2](); } };
document.querySelector("#sp .veil").onclick = () => spot(false); addEventListener("resize", () => on && lay());
addEventListener("keydown", (e) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); spot(!on); } else if (e.key === "Escape") spot(false); });

// Shell
function go(to) {
  const [v, sub] = String(to || "").split("/"), view = V[v] ? v : "overview";
  if (view === "bots" && sub && B(sub)) bot = sub;
  clearInterval(poll);
  $nav.hidden = false;
  $nav.querySelector("em").hidden = !S.waiting.length;
  $main.replaceChildren(...V[view]().flat().filter(Boolean));
  $nav.querySelectorAll("[data-v]").forEach((b) => (b.dataset.v === view ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current")));
  history.replaceState(null, "", "#" + view + (view === "bots" ? "/" + bot : ""));
}
function gate(setPassword) {
  clearInterval(poll); S = null; $nav.hidden = true;
  if (setPassword) return $main.replaceChildren(el("div", { class: "gate" }, el("h1", {}, "One thing left"), el("p", { class: "m", style: "margin:8px 0 16px" }, "In Cloudflare, open this Worker’s Settings, then Variables and Secrets. Add a secret called APP_PASSWORD with at least 12 characters, and deploy it."), el("button", { class: "btn pri", onclick: () => location.reload() }, "I’ve done it")));
  const pw = el("input", { type: "password", name: "password", autocomplete: "current-password", "aria-label": "Password", placeholder: "Password", required: true, autofocus: true });
  $main.replaceChildren(el("div", { class: "gate" }, el("h1", {}, "Control Center"), el("form", { onsubmit: act(async () => { await api("sign-in", { password: pw.value }); await load(); }) }, pw, el("button", { class: "btn pri" }, "Sign in"))));
}
async function load() {
  try { S = await api("state"); go(location.hash.slice(1)); } catch (e) {
    if (!e.gate) $main.replaceChildren(el("h1", {}, "Can’t load right now"), el("p", { class: "m", style: "margin:8px 0 16px" }, e.message), el("button", { class: "btn", onclick: load }, "Try again"));
  }
}
$nav.querySelectorAll("[data-v]").forEach((b) => (b.onclick = () => { go(b.dataset.v); scrollTo(0, 0); }));
addEventListener("hashchange", () => S && go(location.hash.slice(1)));
let left = 0;
document.addEventListener("visibilitychange", () => { if (document.hidden) left = Date.now(); else if (S && Date.now() - left > 60_000 && !document.activeElement?.matches("input,textarea,select")) load(); });
if ("serviceWorker" in navigator) { navigator.serviceWorker.register("/sw.js"); navigator.serviceWorker.addEventListener("message", (e) => load().then(() => S && go(e.data))); }
load();
