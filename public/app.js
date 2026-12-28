const $ = (id) => document.getElementById(id), $main = $("main"), $nav = document.querySelector("nav");
let S, poll, who = "", open = new Set();
const q = { text: "", agent: "", rag: "" }, pf = { text: "", bot: "", status: "" };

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
const dot = (c) => el("span", { class: "dot " + c, "aria-hidden": "true" });
const head = (t, sub, ...right) => el("div", { class: "hd" }, el("div", {}, el("h1", {}, t), sub && el("p", { class: "m" }, sub)), right);
const link = (u, t) => el("a", { class: "btn", href: u, target: "_blank", rel: "noreferrer" }, t);
const copy = (t, label) => el("button", { class: "btn", type: "button", onclick: act(() => navigator.clipboard.writeText(t), "Copied") }, label);
const LV = { fix: "red", look: "amber", save: "green" };
const finding = (f) => el("div", { class: "row" }, el("h3", {}, dot(LV[f.level]), f.title), el("p", { class: "m s" }, f.detail));
const field = (label, props) => el("label", { class: "s" }, label, el("input", props));

const MODEL = { opus: ["Opus", "Research, writing and harder judgment"], sonnet: ["Sonnet", "Everyday work with clear steps"], haiku: ["Haiku", "Quick checks and simple commands"] };
const RUN = { ok: ["green", "Done"], failed: ["red", "Failed"], waiting: ["amber", "Needs you"], started: ["amber", "Running"], missed: ["amber", "Missed"], silent: ["amber", "No report"], queued: ["", "Waiting to be collected"] };
const ready = () => S.bots.filter((b) => b.tested);
const DAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
/** Does something, then redraws without closing what was open. */
const change = (path, body, done) => act(async () => { await api(path, typeof body === "function" ? body() : body); await load(); }, done);
const runRow = (r, title) => el("div", { class: "row r-r" }, el("h3", {}, dot(RUN[r.status][0]), title ?? r.name), el("span", { class: "m s" }, [RUN[r.status][1], r.bot === "claude" || !r.bot ? r.ran_on || MODEL[r.model]?.[0] : name(r.bot)].filter(Boolean).join(" · ")), el("span", {}, r.summary || (r.status === "started" ? "Working on it…" : "")), el("span", { class: "m s" }, title ? "" : when(r.at) + " ", web(r.watch) && el("a", { href: r.watch, target: "_blank", rel: "noreferrer", class: "m" }, "Open run")));
/** A foldout whose inside is only built once it is opened, so a long list stays quick. */
const lazy = (key, sum, body) => { const d = fold(key, sum); const fill = () => { if (d.open && d.childElementCount < 2) d.append(body()); }; d.addEventListener("toggle", fill); fill(); return d; };
/** A foldout that stays open when the page redraws. */
const fold = (key, sum, ...body) => { const d = el("details", { id: key, open: open.has(key) }, el("summary", {}, sum), ...body); d.addEventListener("toggle", () => (d.open ? open.add(key) : open.delete(key))); return d; };

function jobForm(j) {
  const w = j?.when ?? { days: [1, 2, 3, 4, 5], monthday: 0, time: "08:00", tz: Intl.DateTimeFormat().resolvedOptions().timeZone };
  const pick = new Set(w.days), kind = el("select", { name: "kind" }, [["week", "On these days"], ["month", "Once a month"], ["none", "Only when I run it"]].map(([v, t]) => el("option", { value: v, selected: v === (w.monthday ? "month" : w.days.length || !j ? "week" : "none") }, t)));
  const chips = el("div", { class: "days" }, DAY.map((d, i) => el("button", { type: "button", class: "day", "aria-pressed": String(pick.has(i)), "aria-label": d, onclick: (e) => { pick.has(i) ? pick.delete(i) : pick.add(i); e.currentTarget.setAttribute("aria-pressed", String(pick.has(i))); } }, d[0])));
  const date = field("Day of the month", { name: "monthday", type: "number", min: "1", max: "28", value: String(w.monthday || 1) }), time = field(`Time, ${w.tz.split("/").pop().replaceAll("_", " ")}`, { name: "time", type: "time", value: w.time || "08:00" });
  const show = () => { chips.hidden = kind.value !== "week"; date.hidden = kind.value !== "month"; time.hidden = kind.value === "none"; }; kind.onchange = show; show();
  const f = el("form", { class: "in form", onsubmit: act(async () => {
    const v = (k) => f.elements[k].value, days = kind.value === "week" ? [...pick] : [];
    if (kind.value === "week" && !days.length) throw Error("Pick at least one day.");
    const { id } = await api("job-save", { id: j?.id, name: v("name"), bot: f.elements.bot ? v("bot") : (j?.bot ?? "claude"), model: j ? j.model : v("model"), instructions: v("instructions"), context: v("context"), when: { days, monthday: kind.value === "month" ? Number(v("monthday")) : 0, time: v("time"), tz: w.tz } });
    open.delete("new-job"); open.delete("edit-" + id); await load();
  }, "Saved") }, field("Name", { name: "name", value: j?.name ?? "", required: true, maxlength: "80" }),
    ready().some((b) => b.id !== "claude") && el("label", { class: "s" }, "Bot", el("select", { name: "bot" }, S.bots.filter((b) => b.tested || b.id === (j?.bot ?? "claude")).map((b) => el("option", { value: b.id, selected: b.id === (j?.bot ?? "claude") }, b.name)))),
    !j && el("label", { class: "s" }, "Model, for Claude", el("select", { name: "model" }, Object.entries(MODEL).map(([k, [t, d]]) => el("option", { value: k, selected: k === "sonnet" }, `${t}: ${d.toLowerCase()}`)))),
    el("label", { class: "s" }, "When", kind), chips, date, time,
    el("label", { class: "s" }, "What it should do", el("textarea", { name: "instructions", rows: "8", required: true }, j?.instructions ?? "")),
    el("label", { class: "s" }, "Extra context", el("textarea", { name: "context", rows: "4", placeholder: "Anything it should know on every run, such as what you care about right now" }, j?.context ?? "")),
    el("div", { class: "bar" }, el("button", { class: "btn pri" }, j ? "Save" : "Add job"), j && el("button", { class: "btn", type: "button", onclick: act(async () => { if (confirm(`Delete ${j.name}? Its schedule and instructions are gone for good.`)) { await api("job-remove", { id: j.id }); await load(); } }) }, "Delete")));
  return f;
}
const WAIT = () => (S.hub.state === "listening" || S.channels.some((c) => c.state === "listening") ? "Going to Duet now" : "Duet isn’t listening. It gets this when it is");
/** Instructions in your own words. Duet's main channel decides who does it. */
function tell(shown) {
  if (!S.hub.tested) return S.bots.some((b) => b.id === "duet") && el("p", { class: "m s", style: "margin-top:16px" }, "Set up Duet in Settings to answer items and send instructions from here.");
  const text = el("textarea", { rows: "3", required: true, "aria-label": "Instruction for Duet", placeholder: "For example: approve 1 to 3 as they are" }), to = el("select", { "aria-label": "Channel" }, el("option", { value: "" }, "Let Everything decide"), S.channels.map((c) => el("option", { value: c.name, selected: q.agent === c.name }, c.name)));
  const SAY = { queued: WAIT(), started: "Being done now", ok: "Done", failed: "Didn’t work", waiting: "Needs you" };
  return fold("tell", el("h3", { class: "m" }, "Tell Duet"), el("form", { class: "in form", style: "padding-left:0", onsubmit: (e) => act(async () => { await api("instruct", { text: text.value, channel: to.value, listed: shown().map((i) => ({ agent: i.agent, id: i.id })) }); text.value = ""; await load(); }, "Sent to Duet")(e) },
      text, el("p", { class: "m s" }, "Numbers mean the items as numbered below. Approving an email this way sends it."), el("div", { class: "bar" }, to, el("button", { class: "btn pri" }, "Send"))),
    S.asks.slice(0, 5).map((a) => el("p", { class: "s", style: "margin-bottom:8px" }, dot({ ok: "green", failed: "red" }[a.status] ?? "amber"), `${a.note} `, el("span", { class: "m" }, `${SAY[a.status]}${a.result ? `: ${a.result}` : ""} · ${when(a.at)} `), a.status === "queued" && el("button", { class: "btn", onclick: change("undecide", { id: a.id }, "Taken back") }, "Take it back"))));
}
/** Long text starts short. */
function long(text, max = 700) {
  if (text.length <= max + 200) return el("p", { class: "msg" }, text);
  const p = el("p", { class: "msg" }, text.slice(0, max).trimEnd() + "…"), b = el("button", { class: "btn", type: "button", onclick: () => { p.textContent = text; b.remove(); } }, "Show all");
  return [p, b];
}
const out = (u, t, c) => (web(u) ? el("a", { href: u, target: "_blank", rel: "noreferrer", class: c }, t) : t);
/** What an item is about: the person, their post, the role. */
function about(i) {
  if (!i.about) return el("p", { class: "m s" }, "Tap Refresh on Overview to load the details.");
  const a = i.about, p = a.post, x = a.profile.includes("//x.com/"), site = x ? "X" : "LinkedIn", missing = () => el("p", { class: "m s" }, "This post has an image that isn’t saved here. Open the post to see it.");
  const who = a.person && el("div", {}, el("p", { style: "font-weight:600" }, out(a.profile, a.person)), el("p", { class: "m s" }, [p?.handle && `@${p.handle}`, a.role, a.company, p?.date].filter(Boolean).join(" · ")));
  const post = p && el("div", { class: "post" }, who, long(p.text),
    p.images.length ? el("div", { class: p.images.length > 1 ? "pics" : "" }, p.images.map((u) => { const img = el("img", { src: u, alt: p.video ? `Still from the video. It plays on ${site}` : "Image from the post", loading: "lazy" }); img.onerror = () => img.closest("a").replaceWith(missing()); return el("a", { href: a.url, target: "_blank", rel: "noreferrer" }, img); })) : p.media && missing(),
    p.video && p.images.length > 0 && el("p", { class: "m s" }, `This is a video. It plays on ${site}.`), p.counts && el("p", { class: "m s" }, p.counts));
  return [post || who,
    el("div", { class: "bar" }, p && web(a.url) && link(a.url, `Open post on ${site}`), web(a.profile) && link(a.profile, x ? "Open X profile" : "Open LinkedIn profile"), !p && web(a.url) && a.url !== a.profile && link(a.url, i.agent === "jobs" ? "Open posting" : "Open"), web(a.folder) && link(a.folder, "Open documents")),
    a.facts.length > 0 && el("dl", { class: "facts" }, a.facts.map(([k, v]) => [el("dt", { class: "m s" }, k), el("dd", {}, v)])),
    a.recent.length ? el("div", {}, el("p", { class: "s", style: "font-weight:600" }, "Recent activity on LinkedIn"), el("ul", {}, a.recent.map((r) => el("li", { class: "s", style: "margin-top:6px" }, el("span", { class: "m" }, [r.date, r.kind].filter(Boolean).join(" · ") + " "), out(r.url, r.text || "Open"))))) : ["contact-pipeline", "email-outreach", "linkedin-outreach"].includes(i.agent) && el("p", { class: "m s" }, "No recent LinkedIn activity saved for this person.")];
}
/** Just enough markdown for a log entry: paragraphs, bullets and small headings. */
function md(text) {
  const inline = (t) => t.split(/(\*\*[^*]+\*\*|`[^`]+`)/).map((x) => (x.startsWith("**") ? el("strong", {}, x.slice(2, -2)) : x.startsWith("`") ? x.slice(1, -1) : x)), out = [];
  for (const line of text.split("\n")) {
    const li = line.match(/^(\s*)[-*] +(.*)/), h = line.match(/^#+ +(.*)/);
    if (li) { if (out.at(-1)?.tagName !== "UL") out.push(el("ul", { class: "dots" })); out.at(-1).append(el("li", li[1] ? { style: "margin-left:18px" } : {}, inline(li[2]))); }
    else if (h) out.push(el("p", { class: "s", style: "font-weight:600;margin-top:12px" }, h[1]));
    else if (line.trim()) out.push(el("p", {}, inline(line)));
  }
  return out;
}
/** Answering one queue item. The text sent is exactly what is in the box. */
function reply(i) {
  const a = i.answer, ch = i.bot === "duet", was = (i.subject || i.draft) && [i.subject && el("p", {}, el("span", { class: "m s" }, "Subject: "), i.subject), i.draft && el("pre", {}, i.draft)], id = { agent: i.agent, id: i.id };
  if (a && ["queued", "started"].includes(a.status)) return [was, el("p", { class: "s" }, dot("amber"), `${{ approve: i.words.approve, manual: i.words.manual, skip: i.words.skip, revise: "Asked for changes" }[a.action]}. ${a.status === "started" ? "Being done now." : ch ? `${WAIT()}.` : `${name(i.bot)} will collect it.`}${a.note ? ` You asked: ${a.note}` : ""}`), a.status === "queued" && el("div", { class: "bar" }, el("button", { class: "btn", onclick: change("undecide", { id: a.id }, "Taken back") }, "Take it back"))];
  const told = a && el("p", { class: "s" }, dot({ ok: "green", waiting: "amber", failed: "red" }[a.status]), `${{ ok: "Changed", waiting: "Needs you", failed: "Didn’t work" }[a.status]}: ${a.result}`);
  if (!i.can) return [told, i.action && el("p", {}, i.action), was, i.bot === "duet" && el("p", { class: "m s" }, "To answer from here, set up Duet in Settings.")];
  const text = i.draft && el("textarea", { rows: "6", id: "t-" + i.id }, i.draft), subject = i.subject && el("input", { value: i.subject, "aria-label": "Subject" }), note = el("textarea", { rows: "3", required: true, "aria-label": "What should change", placeholder: "For example: shorter, and mention their Toronto event" });
  const send = (action, done) => act(async () => { const sure = { approve: i.words.sure, skip: i.words.skipSure }[action]; if (sure && !confirm(`${i.title}\n\n${sure}`)) return; try { await api("decide", { ...id, action, text: text?.value, subject: subject?.value, note: note.value }); open.delete("ask-" + i.id); } finally { await load(); } say(done); });
  return [told, subject && el("label", { class: "s" }, "Subject", subject), text && el("label", { class: "s" }, "Text", text), el("p", { class: "m s" }, i.words.means),
    el("div", { class: "bar" }, el("button", { class: "btn pri", onclick: send("approve", "Sent to " + name(i.bot)) }, i.words.approve), i.words.manual && el("button", { class: "btn", onclick: send("manual", "Sent to " + name(i.bot)) }, i.words.manual), el("button", { class: "btn", onclick: send("skip", "Sent to " + name(i.bot)) }, i.words.skip)),
    i.draft && fold("ask-" + i.id, el("h3", { class: "m" }, "Ask for changes"), el("form", { class: "in form", onsubmit: (e) => { e.preventDefault(); send("revise", "Sent back")(); } }, el("label", { class: "s" }, "What should change?", note), el("div", { class: "bar" }, el("button", { class: "btn pri" }, "Send back"))))];
}
/** Buttons for a schedule the bot keeps itself. The bot makes the change and reports back. */
function control(r) {
  const b = B(r.bot), last = S.changes.find((c) => c.routine === r.id);
  if (!b || r.bot === "claude") return null;
  const ch = r.bot === "duet" && S.channels.find((c) => c.name === r.channel);
  if (r.bot === "duet" ? !ch || !(S.hub.tested || ch.tested) : !b.tested) return el("p", { class: "m s" }, r.bot === "duet" && !r.channel ? "Duet looks after this one itself. Change it in Duet." : `To pause, run or adjust this from here, set up ${b.name} in Settings.`);
  const ask = (action, label) => el("button", { class: "btn", onclick: act(async () => { if (action === "run" && !confirm(`Run ${r.name} now? It counts toward your ${b.name} plan.`)) return; try { await api("change", { id: r.id, action }); } finally { await load(); } say(`${b.name} will do it`); }) }, label);
  const SAY = { queued: ch ? WAIT() : `${b.name} will collect it${b.starts === "now" ? "" : " at its next check-in"}`, started: "Being done now", ok: "Done", failed: "Didn’t work", waiting: "Needs you" };
  return [el("div", { class: "bar" }, r.enabled ? ask("pause", "Pause") : ask("resume", "Resume"), ask("run", "Run now")),
    last && el("p", { class: "s" }, dot(last.status === "ok" ? "green" : last.status === "failed" ? "red" : "amber"), `${last.action[0].toUpperCase() + last.action.slice(1)}${last.detail ? `: ${last.detail}` : ""}. ${SAY[last.status]}${last.note ? `: ${last.note}` : ""} `, last.status === "queued" && el("button", { class: "btn", onclick: change("change-cancel", { id: last.id }, "Cancelled") }, "Cancel")),
    fold("adjust-" + r.id, el("h3", { class: "m" }, "Adjust"), el("form", { class: "in form", onsubmit: (e) => act(async () => { try { await api("change", { id: r.id, action: "adjust", detail: e.target.elements.detail.value }); open.delete("adjust-" + r.id); } finally { await load(); } }, `${b.name} will make the change`)(e) },
      el("label", { class: "s" }, "What should change?", el("textarea", { name: "detail", rows: "3", required: true, placeholder: "For example: run at 8 AM on weekdays, and skip companies we already contacted" })), el("div", { class: "bar" }, el("button", { class: "btn pri" }, "Send"))))];
}
function jobRow(j) {
  const runs = S.jobRuns.filter((r) => r.job === j.id), last = runs[0];
  const sum = el("div", { class: "job" + (j.on ? "" : " off") }, el("div", {}, el("h3", {}, dot(last ? RUN[last.status][0] : ""), j.name), el("p", { class: "m s" }, j.schedule), el("p", { class: "m s" }, j.on ? `Next ${when(j.next)}` : "Paused", last ? `. ${RUN[last.status][1]} ${when(last.at)}` : "")));
  const flip = el("button", { class: "sw", role: "switch", "aria-checked": String(j.on), "aria-label": `${j.name} is ${j.on ? "on" : "paused"}`, onclick: change("job-turn", { id: j.id, on: !j.on }, j.on ? `${j.name} paused` : `${j.name} is on`) });
  const model = j.bot !== "claude" ? el("span", { class: "m s", style: "margin-top:26px" }, name(j.bot)) : el("select", { "aria-label": `Model for ${j.name}`, onchange: (e) => { const m = e.target.value; act(() => api("job-save", { id: j.id, model: m }), `Runs on ${MODEL[m][0]} from now on`)().then(load); } }, Object.entries(MODEL).map(([k, [t]]) => el("option", { value: k, selected: j.model === k }, t)));
  return el("div", { class: "jobline" }, fold("job-" + j.id, sum, el("div", { class: "in" },
    el("div", { class: "bar" }, el("button", { class: "btn", onclick: act(async () => { if (!confirm(`Run ${j.name} now? It counts toward your ${name(j.bot)} plan.`)) return; await api("job-run", { id: j.id }); await load(); say(j.bot === "claude" ? "Started" : `${name(j.bot)} will collect it`); }) }, "Run now")),
    j.problems.length ? el("div", {}, el("p", { class: "s", style: "font-weight:600" }, "It is told about these on every run"), el("ul", {}, j.problems.map((p) => el("li", { class: "s" }, dot(p.state === "fix holding" ? "green" : "red"), p.what, p.fix && el("span", { class: "m" }, ` Fix: ${p.fix}`))))) : null,
    runs.length ? el("div", {}, runs.slice(0, 5).map((r) => runRow(r, when(r.at)))) : null,
    fold("edit-" + j.id, el("h3", { class: "m" }, "Edit"), jobForm(j)))), model, flip);
}

/** Opens Settings at one part. */
const setup = (id) => { open.add(id); go("settings"); $(id)?.scrollIntoView({ behavior: "smooth" }); };
const installed = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
const iphone = /iPhone|iPad/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

const V = {
  overview() {
    const fix = S.findings.filter((f) => f.level === "fix"), rest = S.findings.length - fix.length, waiting = S.queue.filter((i) => !i.hidden);
    const steps = [["Connect your agents repo", S.repo, "repo"], ["Let Claude report to this app", S.bridged, "connector"], ["Let this app start Claude", B("claude")?.tested, "bot-claude"], ["Turn on phone notifications", S.phones, "alerts"]];
    const left = steps.filter((s) => !s[1]).length;
    const out = [head(!S.repo ? "Welcome" : fix.length ? `${n(fix.length, "thing")} to fix` : "Nothing is broken", S.repo && `${n(waiting.length, "item")} waiting for you, ${waiting.filter((i) => i.rag === "red").length} urgent. Read ${when(S.scanned)}.`,
      S.repo && el("button", { class: "btn", onclick: change("refresh", {}, "Up to date") }, "Refresh"))];
    if (left) out.push(el("div", { class: "todo" }, el("h3", {}, `Finish setting up: ${n(left, "step")} left`), el("ul", {}, steps.map(([t, ok, id]) => el("li", {}, el("span", { class: ok ? "done" : "" }, t), !ok && el("button", { class: "btn", onclick: () => setup(id) }, "Set up"))))));
    out.push(...fix.map(finding));
    if (rest) out.push(el("button", { class: "btn", style: "margin-top:12px", onclick: () => go("health") }, `See ${rest} more to look at`));
    const now = S.jobRuns.filter((r) => r.job && r.status === "started" && Date.now() - Date.parse(r.at) < 108e5);
    if (now.length) out.push(el("h2", {}, "Running now"), ...now.map((r) => runRow(r)));
    const next = [...S.jobs.filter((j) => j.on).map((j) => [j.next, j.name, j.bot === "claude" ? `Claude ${MODEL[j.model][0]}` : name(j.bot)]), ...S.routines.filter((r) => r.enabled && Date.parse(r.nextRun) > Date.now()).map((r) => [r.nextRun, r.name, name(r.bot)])].sort((a, b) => Date.parse(a[0]) - Date.parse(b[0])).slice(0, 6);
    if (next.length) out.push(el("h2", {}, "Up next"), ...next.map(([t, a, b]) => el("div", { class: "row r-n" }, el("h3", {}, a), el("span", { class: "m" }, b), el("span", {}, when(t)))));
    const past = [...S.jobRuns.filter((r) => r.job && !["started", "queued"].includes(r.status)), ...S.runs.map((r) => ({ ...r, name: r.agent }))].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 8);
    if (past.length) out.push(el("h2", {}, "Latest runs"), ...past.map((r) => runRow(r)));
    return out;
  },

  schedules() {
    const others = S.routines.filter((r) => !who || r.bot === who), noted = S.agents.filter((a) => !["duet", "claude"].includes(a.bot) && (!who || a.bot === who) && !S.routines.some((r) => r.bot === a.bot && a.runs.includes(r.name)));
    const used = new Set(["claude", ...S.routines.map((r) => r.bot), ...S.agents.map((a) => a.bot)]);
    const out = [head("Schedules", "Switch jobs on or off, run them now, or change who runs them."), el("div", { class: "tabs filter" }, [["", "All"], ...S.bots.filter((b) => used.has(b.id)).map((b) => [b.id, b.name])].map(([id, t]) => el("button", { class: "pick", "aria-pressed": String(who === id), onclick: () => { who = id; go("schedules"); } }, t)))];
    {
      out.push(el("h2", {}, "Run by this app"));
      if (!who && !ready().length) out.push(el("div", { class: "todo", style: "margin-bottom:12px" }, el("p", {}, "Connect Claude before you switch a job on."), el("button", { class: "btn", style: "margin-top:12px", onclick: () => setup("bot-claude") }, "Connect Claude")));
      out.push(...S.jobs.filter((j) => !who || j.bot === who).map(jobRow), fold("new-job", el("h3", { class: "m" }, S.jobs.length ? "Add a job" : "Add your first job"), jobForm()));
    }
    if (others.length || noted.length) out.push(el("h2", {}, "Run by the bots themselves"), el("p", { class: "m s", style: "margin-bottom:8px" }, "The bot keeps these schedules. Changes you make here are sent to it, and it reports back. Claude’s have to be moved here first."));
    for (const r of [...others].sort((a, b) => a.bot.localeCompare(b.bot))) {
      const bad = r.lastStatus && !["succeeded", "ok", "running"].includes(r.lastStatus);
      out.push(fold("r-" + r.id, el("div", { class: "row r-r" + (r.enabled ? "" : " off") }, el("h3", {}, dot(!r.enabled ? "" : bad ? "red" : "green"), r.name), el("span", { class: "m" }, name(r.bot) + (r.owner ? ` · ${r.owner}` : "")), el("span", {}, r.schedule || "No schedule"), el("span", { class: "m s" }, !r.enabled ? "Paused" : r.lastRun ? `Last ran ${when(r.lastRun)}` : "Not run yet")),
        el("div", { class: "in" }, control(r), r.moved && el("p", {}, "This one also runs from this app now. Pause it in Claude so it doesn’t run twice."),
          r.movable && el("div", {}, el("p", { style: "margin-bottom:8px" }, "Move it here to pause it, edit it or change its model from this app. It starts switched off."), el("button", { class: "btn pri", onclick: change("job-move", { id: r.id }, "Moved. Turn it on when you’re ready.") }, "Move here")), r.nextRun && r.enabled && el("p", { class: "m s" }, `Next run ${when(r.nextRun)}`), r.apps.length ? el("p", { class: "m s" }, `Can reach ${r.apps.join(", ")}`) : null, web(B(r.bot)?.home) && link(B(r.bot).home, `Open ${name(r.bot)}`))));
    }
    out.push(...noted.map((a) => el("div", { class: "row r-r" }, el("h3", {}, a.name), el("span", { class: "m" }, name(a.bot)), el("span", {}, a.runs || "Not stated"), el("span", { class: "m s" }, "From your notes"))));
    if (S.routinesSeen && others.length) out.push(el("p", { class: "m s", style: "margin-top:12px" }, `Claude and Duet lists are from ${when(S.routinesSeen)}.`));
    return out;
  },

  queue() {
    let hit = [];
    const box = el("div"), draw = () => {
      const t = q.text.toLowerCase();
      hit = S.queue.filter((i) => (q.rag === "hidden" ? i.hidden : !i.hidden && (!q.rag || i.rag === q.rag)) && (!q.agent || i.agent === q.agent) && (!t || (i.title + i.reason + i.action + i.agent).toLowerCase().includes(t)));
      box.replaceChildren(el("p", { class: "m s", style: "margin:16px 0 8px" }, n(hit.length, "item")), ...hit.map((i, at) => lazy(`item-${i.agent}-${i.id}`,
        [el("h3", {}, dot(i.rag), `${at + 1}. ${i.title}`), el("p", { class: "m s" }, [i.agent, i.added && `added ${i.added.slice(0, 10)}`, i.reason].filter(Boolean).join(" · "))],
        () => el("div", { class: "in" }, i.check && el("p", { class: "s" }, dot("amber"), i.check), about(i), reply(i), el("div", { class: "bar" }, web(i.link) && i.link !== i.about?.url && link(i.link, "Open review page"), i.draft && el("button", { class: "btn", type: "button", onclick: act((e) => navigator.clipboard.writeText(box.querySelector(`#t-${CSS.escape(i.id)}`)?.value ?? i.draft), "Copied") }, "Copy text"),
          el("button", { class: "btn", onclick: act(async () => { await api("hide", { agent: i.agent, id: i.id, on: !i.hidden }); i.hidden = !i.hidden; draw(); }) }, i.hidden ? "Show again" : "Hide here"))))));
    };
    const pick = (k, label, opts) => el("select", { "aria-label": label, onchange: (e) => { q[k] = e.target.value; draw(); } }, el("option", { value: "" }, label), opts.map(([v, t]) => el("option", { value: v, selected: q[k] === v }, t)));
    draw();
    return [head("Queue", "Everything waiting for you, most urgent first."), tell(() => hit), el("div", { class: "bar" }, el("input", { type: "search", "aria-label": "Search the queue", placeholder: "Search the queue", value: q.text, style: "max-width:340px", oninput: (e) => { q.text = e.target.value; draw(); } }),
      pick("agent", "All agents", [...new Set(S.queue.map((i) => i.agent))].sort().map((a) => [a, a])), pick("rag", "Any status", [["red", "Red"], ["amber", "Amber"], ["green", "Green"], ["hidden", "Hidden"]])), box];
  },

  agents() {
    if (!S.agents.length) return [head("Agents and memory", "Connect your agents repo in Settings to see them.")];
    return [head("Agents and memory", "What each agent is, when it runs, and every file, app and repo its instructions point to."), ...S.agents.map((a) => {
      const by = {}; for (const r of a.reads) (by[r.category] ??= []).push(r);
      return el("details", { id: "agent-" + a.name }, el("summary", {}, el("div", { class: "row r-a" }, el("h3", {}, a.name), el("span", { class: "m" }, name(a.bot)), el("span", {}, a.runs || "No schedule stated"), el("span", { class: "m s num" }, `${a.queue} open`))),
        el("div", { class: "in" }, el("p", {}, a.description), el("p", { class: "m s" }, `Main instructions: ${n(a.words, "word")}, read on every run.`), Object.entries(by).map(([c, rs]) => el("div", { class: "cat" }, el("span", { class: "m" }, c), el("ul", {}, rs.map((r) => el("li", {}, r.name.replace(`agents/${a.name}/`, ""), r.words ? el("span", { class: "m s" }, `  ${n(r.words, "word")}`) : null))))), a.missing.length ? el("p", { class: "err" }, `Named but not found: ${a.missing.join(", ")}`) : null));
    })];
  },

  preferences() {
    if (!S.repo) return [head("Preferences", "Connect your repos in Settings to see what your bots have logged.")];
    const P = S.prefs, TONE = { pending: "amber", approved: "green", declined: "" }, box = el("div"), who = (e) => [e.bot, e.sub].filter(Boolean).join(", ");
    const req = (e) => `Make entry ${e.id} permanent. In ${S.prefsRepo}, follow its AGENTS.md: add the entry's proposed preference to the matching file in preferences/, set the entry's status to approved, and commit both to main. Do this yourself; it isn't work for a channel. If it contradicts a preference already there, change nothing and ask me.`;
    const permanent = (e) => {
      const ask = S.asks.find((a) => a.note.startsWith(`Make entry ${e.id} permanent`)), idea = e.parts.find((p) => /^proposed/i.test(p.title))?.text ?? "";
      if (e.status !== "pending" || !idea || /^none\b/i.test(idea)) return null;
      if (ask && ask.status !== "failed") return el("p", { class: "s" }, dot(ask.status === "ok" ? "green" : "amber"), { queued: WAIT(), started: "Duet is adding it now", ok: "Added. It shows here after the next refresh", waiting: "Duet needs you" }[ask.status], ask.result ? `: ${ask.result}` : ".");
      return [ask && el("p", { class: "s" }, dot("red"), `Didn’t work: ${ask.result}`), el("div", { class: "bar" }, S.hub.tested ? el("button", { class: "btn pri", onclick: change("instruct", { text: req(e) }, "Sent to Duet") }, "Make permanent") : copy(req(e), "Copy request to make it permanent")), el("p", { class: "m s" }, S.hub.tested ? "Duet adds it to the preferences every bot reads." : "Paste it to any bot that can edit your preferences repo.")];
    };
    const draw = () => {
      const t = pf.text.toLowerCase(), hit = P.entries.filter((e) => (!pf.bot || e.bot === pf.bot) && (!pf.status || e.status === pf.status) && (!t || JSON.stringify(e).toLowerCase().includes(t)));
      box.replaceChildren(el("p", { class: "m s", style: "margin:16px 0 8px" }, hit.length === 1 ? "1 entry" : `${hit.length} entries`), ...hit.map((e) => lazy("log-" + e.id, [el("h3", {}, dot(TONE[e.status] ?? ""), e.name), el("p", { class: "m s" }, [e.id, who(e), e.task, e.status].filter(Boolean).join(" · ")), el("p", { class: "s" }, e.description)],
        () => el("div", { class: "in" }, [...e.parts].sort((a, b) => /^proposed/i.test(b.title) - /^proposed/i.test(a.title)).map((p, at) => el("div", at || !/^proposed/i.test(p.title) ? {} : { class: "post" }, el("p", { class: "m s" }, p.title), md(p.text))), permanent(e), el("div", { class: "bar" }, link(`https://github.com/${S.prefsRepo}/blob/main/logs/${e.id}.md`, "Open on GitHub"))))));
    };
    const pick = (k, label, opts) => el("select", { "aria-label": label, onchange: (e) => { pf[k] = e.target.value; draw(); } }, el("option", { value: "" }, label), opts.map((v) => el("option", { value: v, selected: pf[k] === v }, v[0].toUpperCase() + v.slice(1))));
    draw();
    const wait = P.entries.filter((e) => e.status === "pending").length;
    return [head("Preferences", `What your bots have logged, newest first. ${wait ? `${wait} still to decide.` : "Nothing left to decide."}`, el("button", { class: "btn", onclick: change("refresh", {}, "Up to date") }, "Refresh")),
      el("h2", { style: "margin-top:0" }, "Permanent"), P.rules.length ? P.rules.map((r) => fold("rule-" + r.name, el("h3", {}, r.title), el("div", { class: "in" }, md(r.text)))) : el("p", { class: "m" }, "Nothing yet. Entries you make permanent show here, and every bot reads them."),
      el("h2", {}, "Log"), P.entries.length ? [el("div", { class: "bar" }, el("input", { type: "search", "aria-label": "Search the log", placeholder: "Search the log", value: pf.text, style: "max-width:340px", oninput: (e) => { pf.text = e.target.value; draw(); } }), pick("bot", "All bots", [...new Set(P.entries.map((e) => e.bot).filter(Boolean))].sort()), pick("status", "Any status", ["pending", "approved", "declined"])), box] : el("p", { class: "m" }, "Nothing logged yet. Tell any bot to log something to your preferences.")];
  },
  health() {
    const what = el("input", { "aria-label": "What broke", placeholder: "What broke?", style: "max-width:380px" }), job = el("select", { "aria-label": "Which job" }, el("option", { value: "" }, "Not about one job"), S.jobs.map((j) => el("option", {}, j.name))), save = (p, b, t) => act(async () => { await api(p, b()); await load(); }, t);
    return [head("Health", "What needs attention, and what broke and whether the fix held."), ...S.findings.map(finding), !S.findings.length && el("p", { class: "m" }, "Nothing needs you."),
      el("h2", {}, "Breaks and fixes"), el("p", { class: "m s", style: "margin-bottom:12px" }, "What you record for a job is sent to Claude every time that job runs, so it can avoid the problem or use the fix. A failed run adds itself here."), el("form", { class: "bar", style: "margin-bottom:14px", onsubmit: save("break", () => ({ what: what.value, agent: job.value }), "Recorded") }, what, job, el("button", { class: "btn" }, "Record")),
      ...S.breaks.map((b) => {
        const fix = el("input", { "aria-label": `What fixed: ${b.what}`, placeholder: "What fixed it?", style: "max-width:340px" });
        return el("div", { class: "row" }, el("h3", {}, dot(b.state === "fix holding" ? "green" : "red"), b.agent && `${b.agent}: `, b.what), el("p", { class: "m s" }, `${b.state[0].toUpperCase() + b.state.slice(1)}. ${b.fix ? `Fix: ${b.fix}` : `Since ${when(b.opened)}`}`),
          b.state === "fix holding" ? el("div", {}, el("button", { class: "btn", onclick: save("reopen", () => ({ id: b.id }), "Reopened") }, "It came back")) : el("form", { class: "bar", onsubmit: save("fix", () => ({ id: b.id, fix: fix.value }), "Saved") }, fix, el("button", { class: "btn" }, "Mark fixed")));
      })];
  },

  settings() {
    const val = (f, k) => f.elements[k].value, form = (path, build, done, ...kids) => { const f = el("form", { class: "in", onsubmit: (e) => act(async () => { await api(path, build(f)); await load(); }, done)(e) }, ...kids); return f; };
    const mcp = location.origin + "/mcp", A = { replies: "When a job finishes", problems: "When something breaks or needs your OK", queue: "When something urgent joins the queue" };
    /** Related settings share one box. Each setting is a line: what it is, its value, what you can do. */
    const box = (id, title, sub, ...lines) => el("section", { id, class: "box" }, el("header", {}, el("h2", {}, title), sub && el("p", { class: "m s" }, sub)), lines);
    const line = (label, value, ...more) => el("div", { class: "line" }, el("span", { class: "lab" }, label), el("div", { class: "val" }, value), el("div", { class: "do" }, more));
    const step = (t, text, ...more) => el("li", {}, t, text && el("pre", { style: "margin:8px 0" }, text.replace("{url}", mcp)), el("div", { class: "bar", style: "margin:8px 0" }, text && copy(text.replace("{url}", mcp), "Copy message"), more));
    /** A key is shown once, right here, and never again. */
    const keyPart = (b) => {
      const box = el("div", { style: "margin:8px 0" }), idle = () => box.replaceChildren(el("div", { class: "bar" }, el("button", { class: "btn pri", type: "button", onclick: act(async () => {
        if (b.hasKey && !confirm(`Replace ${b.name}’s key? The old one stops working right away.`)) return;
        const { key } = await api("key", { id: b.id });
        b.hasKey = true;
        box.replaceChildren(el("pre", { class: "once", style: "margin-bottom:8px" }, key), el("div", { class: "bar" }, copy(key, "Copy key"), el("span", { class: "m s" }, `Shown once. Paste it only into ${b.name}’s secure prompt.`)));
      }) }, b.hasKey ? "Replace key" : "Make a key"), b.hasKey && el("span", { class: "m s" }, "A key is active."), b.hasKey && el("button", { class: "btn", type: "button", onclick: act(async () => { await api("key-drop", { id: b.id }); b.hasKey = false; idle(); }, "Key removed") }, "Remove key")));
      idle(); return box;
    };
    const has = (id) => S.routines.some((r) => r.bot === id), T = S.setup;
    /** The last steps are the same for every bot: paste what it needs, then prove it reports back. */
    const prove = (b) => { const t = S.jobRuns.find((r) => !r.job && r.bot === b.id), ok = !b.connect || b.linked; return el("li", {}, b.starts === "now" ? "Test it." : `Test it, then run the check-in in ${b.name}, or wait for the next one.`, el("div", { class: "bar", style: "margin:8px 0" }, el("button", { class: b.tested ? "btn" : "btn pri", type: "button", disabled: !ok, onclick: change("runner-test", { bot: b.id }, b.starts === "now" ? "Test sent" : "Waiting for its next check-in") }, b.tested ? "Test again" : "Test it"), el("span", { class: "m s" }, b.tested ? `Ready since ${when(b.tested)}` : ok ? "Not tested yet" : "Paste its webhook first")), t && runRow(t)); };
    const paste = (b) => el("li", {}, `Copy the ${b.connect.urlLabel.toLowerCase()} and ${b.connect.keyLabel.toLowerCase()} from the routine and paste them here. Never put the key in a chat.`,
      form("runner", (f) => ({ bot: b.id, url: val(f, "url"), key: val(f, "key") }), "Saved. Test it next.", field(b.connect.urlLabel, { name: "url", type: "url", required: true, autocomplete: "off" }), field(b.connect.keyLabel, { name: "key", type: "password", required: true, autocomplete: "off" }), el("div", { class: "bar" }, el("button", { class: b.linked ? "btn" : "btn pri" }, b.linked ? "Replace" : "Save"), b.linked && el("button", { class: "btn", type: "button", onclick: change("runner-drop", { bot: b.id }, "Disconnected") }, "Disconnect"))));
    const guide = {
      duet: (b) => {
        const c = S.hub, t = c.test, on = c.state === "listening", late = t?.status === "queued" && !on;
        return [el("p", { class: "m s" }, "Everything, Duet’s main channel, listens for you and passes each request to the channel that does the work."), el("ol", { class: "steps" },
          step("Send this in Duet, in Everything.", c.message, link(b.home, "Open Duet")),
          el("li", {}, "Wake it up. Nothing real happens. Duet should answer within a minute.", el("div", { class: "bar", style: "margin:8px 0" }, el("button", { class: c.tested ? "btn" : "btn pri", type: "button", onclick: change("channel-test", { name: c.name }, on ? "Sent. It should wake within a minute." : "Saved. It runs when Everything connects.") }, c.tested ? "Test again" : "Wake it up")),
            el("p", { class: "s" }, dot(on ? "green" : c.state ? "red" : ""), on ? "Everything is listening." : { stopped: "Everything stopped listening. Send the message in step 1 again.", "can't wait": "Everything connected, but it can’t stay connected. Tell Claude in your build chat." }[c.state] ?? "Everything hasn’t connected yet. Send the message in step 1 first.", c.seen && el("span", { class: "m" }, ` Last heard ${when(c.seen)}.`)),
            t && el("p", { class: "s" }, dot({ ok: "green", failed: "red" }[t.status] ?? "amber"), late ? "The test is saved. It runs as soon as Everything connects." : { queued: "Waiting for Duet to pick it up.", started: "Picked up. Waiting for its answer.", ok: "It woke up and answered.", failed: `Didn’t work: ${t.result}`, waiting: t.result }[t.status])))];
      },
      "grok-bot": (b) => [el("ol", { class: "steps" }, step("In the Grok bot you want to see, send this. Press Connect on its card, then sign in with your Control Center password. The page will name cursor.com, which runs Grok Bot’s sign-in.", T["grok-bot"].connect, link(b.home, "Open Grok Bot")), step("Send it this, so its schedules show here.", T["grok-bot"].report), step("In one bot, send this. It makes the routine this app will wake.", T["grok-bot"].work), paste(b), prove(b)), el("p", { class: "m s" }, "Schedules belong to each Grok bot, so do steps 1 and 2 in every bot you want to see.")],
      muse: (b) => el("ol", { class: "steps" }, el("li", {}, "Make a key and copy it.", keyPart(b)), step("Send Muse this. When its secure prompt opens, paste the key there, never in the chat.", T.muse.connect, link(b.home, "Open Muse")), step("Send it this, so its schedules show here.", T.muse.report), step("Send it this, so it checks in twice a day.", T.muse.work), prove(b)),
    };
    const C = B("claude"), c = C.linked && C, test = S.jobRuns.find((r) => !r.job && r.bot === "claude");
    guide.claude = () => [
      el("p", { class: "m s" }, "This app starts Claude through one saved task, which covers every job. Runs count toward your plan. Keep usage credits off in Claude so you never pay extra."),
      c && el("div", { class: "bar" }, el("button", { class: c.tested ? "btn" : "btn pri", onclick: change("runner-test", {}, "Test started. It takes a few minutes.") }, c.tested ? "Test again" : "Test it"), el("button", { class: "btn", onclick: change("runner-drop", {}, "Disconnected") }, "Disconnect")),
      test && runRow(test),
      fold("claude-setup", el("h3", { class: "m" }, c ? "Setup steps" : "Set up"), form("runner", (f) => ({ url: val(f, "url"), key: val(f, "key") }), "Saved. Test it next.",
        el("ol", { class: "steps" }, el("li", {}, "Copy the instructions and open Claude’s scheduled tasks.", el("div", { class: "bar", style: "margin:8px 0" }, copy(S.runnerPrompt, "Copy instructions"), link("https://claude.ai/code/routines", "Open scheduled tasks"))),
          el("li", {}, "Make one task for this app, or edit the one you have. Paste the instructions as its prompt, replacing what is there."), el("li", {}, "Choose Sonnet as its model. It hands each job to the model you pick here."), el("li", {}, "Under Trigger, choose API only. This app keeps the schedule."), el("li", {}, "Under Repository, add every repo your jobs work in."), el("li", {}, "Under Connectors, keep this app’s connector and only the apps your jobs need."),
          el("li", {}, c ? "Save it, then test it above. The token stays the same." : "Save it, then paste its token and Fire URL here. The token is shown once. The URL is under Edit, in the API trigger.")),
        c && el("p", { class: "m s", style: "margin-top:12px" }, "Already connected. Fill these in only if you made a new token or a different task. It replaces the current one."),
        field("Fire URL", { name: "url", type: "url", required: true, autocomplete: "off" }), field("Token", { name: "key", type: "password", required: true, autocomplete: "off" }), el("div", { class: "bar" }, el("button", { class: c ? "btn" : "btn pri" }, c ? "Replace" : "Save")))),
    ];
    /** One line on where each bot stands. */
    const status = (b) => {
      if (b.id === "duet") { const h = S.hub; return h.state === "listening" ? (h.tested ? ["green", "Listening"] : ["amber", "Listening, not tested"]) : h.state === "stopped" ? ["red", "Stopped listening"] : h.state ? ["red", "Can’t stay connected"] : has(b.id) ? ["amber", "Schedules only"] : ["", "Not set up"]; }
      return b.tested ? ["green", "Ready"] : b.linked ? ["amber", "Not tested"] : b.seen ? ["amber", "Connected, not tested"] : has(b.id) ? ["amber", "Schedules only"] : ["", "Not set up"];
    };
    const file = el("input", { type: "file", accept: "application/json,.json", hidden: true, onchange: act(async () => {
      const f = file.files[0]; file.value = "";
      if (!f) return;
      let d; try { d = JSON.parse(await f.text()); } catch { throw Error("That file isn’t a backup."); }
      const r = await api("restore", d); await load(); say(`Added ${n(r.jobs, "job")} and ${n(r.breaks, "problem")}. Jobs start switched off.`);
    }) });
    return [head("Settings", null, el("button", { class: "btn", onclick: act(async () => { await api("sign-out", {}); gate(); }) }, "Sign out")),
      box("bots", "Bots", "Every bot this app works with. Open one to connect or test it.",
        S.bots.map((b) => fold("bot-" + b.id, line(b.name, (([c, t]) => el("span", {}, dot(c), t))(status(b)), el("span", { class: "m s seen" }, b.seen && `Last connected ${when(b.seen)}`)),
          el("div", { class: "in" }, guide[b.id] ? guide[b.id](b) : [el("p", {}, `Add the connector to ${b.name}, or give it a key. Then ask it to call save_routines with bot “${b.id}” and every schedule it has.`), keyPart(b), el("button", { class: "btn", onclick: act(async () => { if (confirm(`Remove ${b.name}?`)) { await api("bot-remove", { id: b.id }); await load(); } }) }, `Remove ${b.name}`)]))),
        fold("add-bot", line("Add another bot"), form("bot-add", (f) => ({ name: val(f, "name"), home: val(f, "home") }), "Added", field("Name", { name: "name", required: true }), field("Web address, optional", { name: "home", type: "url", placeholder: "https://" }), el("div", { class: "bar" }, el("button", { class: "btn pri" }, "Add"))))),
      box("repo", "Repos", "Where your agents’ instructions and tasks live. They are only ever read.",
        S.repo && [line("Agents", S.repo), line("Queue", S.queueRepo || "In the agents repo"), line("Preferences", S.prefsRepo || "None"), line("GitHub token", "Saved, read-only"), line("Last read", when(S.scanned), el("button", { class: "btn", onclick: change("refresh", {}, "Up to date") }, "Refresh"))],
        fold("repo-edit", line(S.repo ? "Change repos or token" : "Connect your repos"), form("repo", (f) => ({ repo: val(f, "repo"), queue: val(f, "queue"), prefs: val(f, "prefs"), token: val(f, "token") }), "Connected", field("Agents repo", { name: "repo", value: S.repo, placeholder: "owner/my-agents", required: true, autocapitalize: "off" }), field("Queue repo, if tasks have their own", { name: "queue", value: S.queueRepo, placeholder: "owner/my-queue", autocapitalize: "off" }), field("Preferences repo, if you keep one", { name: "prefs", value: S.prefsRepo, placeholder: "owner/my-preferences", autocapitalize: "off" }), field("GitHub token, read-only", { name: "token", type: "password", autocomplete: "off", placeholder: S.repo ? "Saved. Paste a new one to replace it." : "github_pat_…" }),
          el("p", { class: "m s" }, "On GitHub, choose Only select repositories, pick each repo above, then give Contents read-only access."), el("div", { class: "bar" }, el("button", { class: "btn pri" }, S.repo ? "Save" : "Connect"), link("https://github.com/settings/personal-access-tokens/new", "Make a token"))))),
      box("connector", "Connector", "One address for every bot. They use it to collect work and report back.",
        line("Address", mcp, copy(mcp, "Copy address")), line("Sign-in", "Your Control Center password, or a key for bots that need one"), line("Last used", S.bridged ? when(S.bridged) : "Never", link("https://claude.ai/customize/connectors", "Open in Claude"))),
      box("alerts", "Notifications", "", line("This device", phonePart()), Object.entries(A).map(([k, t]) => el("div", { class: "line flip" }, el("span", {}, t), el("button", { class: "sw", role: "switch", "aria-checked": String(S.alerts[k]), "aria-label": t, onclick: act(async () => { await api("alert", { kind: k, on: !S.alerts[k] }); await load(); }) })))),
      box("backup", "Backup", "Your jobs, problems and run history, without keys or tokens.",
        line("Download", "Save a copy to this device", el("a", { class: "btn", href: "/api/backup", download: "" }, "Download")), line("Restore", "Adds what is missing. Never replaces what is here", el("button", { class: "btn", onclick: () => file.click() }, "Restore")), file),
    ];
  },
};

function phonePart() {
  const box = el("div");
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
const CATS = ["Schedules", "Queue", "Agents", "Files", "Problems"], goo = $("goo"), si = $("si");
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
    Schedules: () => [...S.jobs.map((j) => [j.name, name(j.bot), () => { who = ""; open.add("job-" + j.id); go("schedules"); $("job-" + j.id)?.scrollIntoView(); }]), ...S.routines.map((r) => [r.name, name(r.bot), () => { who = ""; open.add("r-" + r.id); go("schedules"); $("r-" + r.id)?.scrollIntoView(); }])],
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
  const view = V[to] ? to : "overview";
  clearTimeout(poll);
  $nav.hidden = false;
  $main.replaceChildren(...V[view]().flat(3).filter(Boolean));
  $nav.querySelectorAll("[data-v]").forEach((b) => (b.dataset.v === view ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current")));
  history.replaceState(null, "", "#" + view);
  // While something is running, keep the page fresh, but never while you are typing.
  const busy = (x) => x && ["queued", "started"].includes(x.status) && Date.now() - Date.parse(x.at) < 36e5;
  if (S.jobRuns.some((r) => r.status === "started" && busy(r)) || S.queue.some((i) => busy(i.answer)) || S.changes.some(busy) || S.asks.some(busy) || busy(S.hub.test) || (view === "settings" && open.has("bot-duet") && S.hub.state !== "listening")) poll = setTimeout(function tick() { if (document.hidden || on || document.activeElement?.matches("input,textarea,select") || document.querySelector(".form")?.offsetParent || document.querySelector(".once") || [...document.querySelectorAll("textarea,main form input")].some((t) => t.value !== t.defaultValue)) poll = setTimeout(tick, 8000); else load(); }, 8000);
}
function gate(setPassword) {
  clearTimeout(poll); S = null; $nav.hidden = true;
  if (setPassword) return $main.replaceChildren(el("div", { class: "gate" }, el("h1", {}, "One thing left"), el("p", { class: "m", style: "margin:8px 0 16px" }, "In Cloudflare, open this Worker’s Settings, then Variables and Secrets. Add a secret called APP_PASSWORD with at least 12 characters, and deploy it."), el("button", { class: "btn pri", onclick: () => location.reload() }, "I’ve done it")));
  const pw = el("input", { type: "password", name: "password", autocomplete: "current-password", "aria-label": "Password", placeholder: "Password", required: true, autofocus: true });
  $main.replaceChildren(el("div", { class: "gate" }, el("h1", {}, "Control Center"), el("form", { onsubmit: act(async () => { await api("sign-in", { password: pw.value }); await load(); }) }, pw, el("button", { class: "btn pri" }, "Sign in"))));
}
async function load() {
  try {
    const was = S?.build;
    S = await api("state");
    // The app was updated while this page was open. Get the new page, so it matches the server.
    if (was && was !== S.build) return location.reload();
    go(location.hash.slice(1));
  } catch (e) {
    if (!e.gate) $main.replaceChildren(el("h1", {}, "Can’t load right now"), el("p", { class: "m", style: "margin:8px 0 16px" }, e.message), el("button", { class: "btn", onclick: load }, "Try again"));
  }
}
$nav.querySelectorAll("[data-v]").forEach((b) => (b.onclick = () => { go(b.dataset.v); scrollTo(0, 0); }));
addEventListener("hashchange", () => S && go(location.hash.slice(1)));
let left = 0;
document.addEventListener("visibilitychange", () => { if (document.hidden) left = Date.now(); else if (S && Date.now() - left > 60_000 && !document.activeElement?.matches("input,textarea,select")) load(); });
if ("serviceWorker" in navigator) { navigator.serviceWorker.register("/sw.js"); navigator.serviceWorker.addEventListener("message", (e) => load().then(() => S && go(e.data))); }
load();
