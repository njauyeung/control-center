import { AGENT, APP, BOT, SIGN } from "./icons.js";
import { place, trees } from "./flow.js";
const $ = (id) => document.getElementById(id), $main = $("main"), $nav = document.querySelector("nav");
let S, poll, open = new Set();
/** What you typed on a card, kept while the page redraws. */
const edits = new Map();
const q = { agent: "", rag: "", from: "" }, rf = { agent: "", bot: "" };
/** Reports already opened, so redrawing the page doesn't fetch them again. */
const bodies = new Map();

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
const head = (t, sub, ...right) => el("div", { class: "hd" }, el("div", {}, el("h1", {}, t), sub && el("p", { class: "m" }, sub)), el("div", { class: "tools" }, right));
const link = (u, t) => el("a", { class: "btn", href: u, target: "_blank", rel: "noreferrer" }, t);
const copy = (t, label) => el("button", { class: "btn", type: "button", onclick: act(() => navigator.clipboard.writeText(t), "Copied") }, label);
/** Related things share one box. */
const panel = (id, title, sub, ...kids) => el("section", { id, class: "box" }, el("header", {}, el("h2", {}, title), sub && el("p", { class: "m s" }, sub)), kids);
/** One plain row inside a box. */
const cell = (...kids) => el("div", { class: "cell" }, kids);
/** Every page has the same one. */
const ICON = {
  redo: '<path d="M19.500 12a7.500 7.500 0 1 1-2.300-5.400M19.500 3.500v4.500H15"/>',
  check: '<path d="M5 12.500l4.500 4.500L19 7.500"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>', pencil: '<path d="M4 20l1-4.500L16 4.500l3.500 3.500L8.500 19z"/>', send: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  bin: '<path d="M4 7h16M9 7V4.500h6V7M6 7l1 13h10l1-13M10 11v5.500M14 11v5.500"/>', copy: '<rect x="9" y="9" width="11" height="11" rx="2.500"/><path d="M15 9V6.500A2.500 2.500 0 0 0 12.500 4h-6A2.500 2.500 0 0 0 4 6.500v6A2.500 2.500 0 0 0 6.500 15H9"/>',
  shrink: '<path d="M4 10h6V4M20 10h-6V4M4 14h6v6M20 14h-6v6"/>', grow: '<path d="M4 9.500V4h5.500M20 9.500V4h-5.500M4 14.500V20h5.500M20 14.500V20h-5.500"/>', doc: '<path d="M7 3.500h7l4 4V20.500H7zM14 3.500v4h4M10 12.500h5M10 16h5"/>', clock: '<circle cx="12" cy="12" r="8.500"/><path d="M12 7v5l3.500 2"/>', inn: '<path d="M12 4v10M8 10.500l4 4 4-4M5 19.500h14"/>', bot: '<rect x="4.500" y="8" width="15" height="11" rx="3"/><path d="M12 8V4.500M9 13v1M15 13v1"/>', hand: '<path d="M4 12.500l5 5L20 6.500"/>', outt: '<path d="M12 15V5M8 8.500l4-4 4 4M5 19.500h14"/>', link: '<path d="M5 12h13M13 7l5 5-5 5"/>', plus: '<path d="M12 5v14M5 12h14"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.500 11.500a6.500 6.500 0 0 0 13 0M12 18v3"/>',
  heart: '<path d="M12 20S4 15 4 9.300A4.200 4.200 0 0 1 12 7a4.200 4.200 0 0 1 8 2.300C20 15 12 20 12 20z"/>', reply: '<path d="M20 11.500a7.500 7.500 0 0 1-11 6.600L4 19.500l1.400-4.600A7.500 7.500 0 1 1 20 11.500z"/>',
};
/** The round badge that stands for an agent, a bot or an app: one colour for all, or the owner's own picture. */
const letter = (k) => (k ? `<text x="8" y="12" text-anchor="middle" font-size="11" font-weight="600">${k.replace(/[^a-z0-9]/gi, "")[0]?.toUpperCase() ?? ""}</text>` : SIGN.any);
const faceId = (k, map) => `${map === BOT ? "bot" : "agent"}/${k}`, pictured = (id) => S?.icons?.[id];
function face(k, map = AGENT, cls = "") {
  const own = map !== APP && pictured(faceId(k, map)), e = el("span", { class: `face ${own ? "pic " : ""}${cls}`, "aria-hidden": "true" });
  if (own) { e.append(el("img", { src: `/api/icon?id=${encodeURIComponent(faceId(k, map))}&v=${encodeURIComponent(own)}`, alt: "" })); return e; }
  const [box, art] = Array.isArray(map[k]) ? map[k] : ["0 0 16 16", map[k] ?? letter(k)];
  e.innerHTML = `<svg viewBox="${box}">${art}</svg>`; return e;
}
/** Makes any picture a small square, so it loads quickly and never stretches. */
async function square(file) {
  let pic; try { pic = await createImageBitmap(file); } catch { throw Error("That file isn’t a picture this browser can open. Use a PNG."); }
  const c = el("canvas", { width: 192, height: 192 }), side = Math.min(pic.width, pic.height), g = c.getContext("2d");
  g.imageSmoothingQuality = "high"; g.drawImage(pic, (pic.width - side) / 2, (pic.height - side) / 2, side, side, 0, 0, 192, 192);
  return new Promise((ok) => c.toBlob(ok, "image/png"));
}
/** A badge with a pencil on it. Press it to pick your own picture. */
function editFace(k, map = AGENT, cls = "", label = k) {
  const id = faceId(k, map), wrap = el("span", { class: "face-edit" });
  const up = el("input", { type: "file", accept: "image/png,image/jpeg,image/webp", hidden: true, onchange: act(async () => {
    const f = up.files[0]; up.value = ""; if (!f) return;
    const res = await fetch("/api/icon?id=" + encodeURIComponent(id), { method: "POST", headers: { "Content-Type": "image/png" }, body: await square(f) });
    if (!res.ok) throw Error((await res.json().catch(() => ({}))).error ?? "That picture didn’t go through. Try again.");
    await load(); draw(); say("Icon changed");
  }), onclick: (e) => e.stopPropagation() });
  const stop = (f) => (e) => { e.preventDefault(); e.stopPropagation(); f(e); };
  const draw = () => wrap.replaceChildren(el("button", { type: "button", "aria-label": `Change the icon of ${label}`, title: "Change the icon", onclick: stop(() => up.click()) }, face(k, map, cls), icon("pencil")), up,
    ...(pictured(id) ? [el("button", { class: "more s back-icon", type: "button", onclick: stop(act(async () => { await api("icon-drop", { id }); await load(); draw(); }, "Back to the usual icon")) }, "Reset")] : []));
  draw(); return wrap;
}
const sign = (k) => { const e = el("span", { class: "sign16", "aria-hidden": "true" }); e.innerHTML = `<svg viewBox="0 0 16 16">${SIGN[k]}</svg>`; return e; };
const icon = (k) => { const e = el("span", { class: "ic", "aria-hidden": "true" }); e.innerHTML = `<svg viewBox="0 0 24 24">${ICON[k]}</svg>`; return e; };
const tap = (k, label, onclick, cls = "") => el("button", { class: `ico ${cls}`, type: "button", "aria-label": label, title: label, disabled: !onclick, onclick: onclick || (() => {}) }, icon(k));
const field = (label, props) => el("label", { class: "s" }, label, el("input", props));

const MODEL = { opus: ["Opus", "Research, writing and harder judgment"], sonnet: ["Sonnet", "Everyday work with clear steps"], haiku: ["Haiku", "Quick checks and simple commands"] };
const RUN = { ok: ["green", "Done"], failed: ["red", "Failed"], waiting: ["amber", "Needs you"], started: ["amber", "Running"], missed: ["amber", "Missed"], silent: ["amber", "No report"], queued: ["", "Waiting to be collected"] };
const ready = () => S.bots.filter((b) => (b.id === "duet" ? S.hub.tested : b.tested));
const DAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
/** Does something, then redraws without closing what was open. */
const change = (path, body, done) => act(async () => { await api(path, typeof body === "function" ? body() : body); await load(); }, done);
const runRow = (r, title) => el("div", { class: "row r-r" }, el("h3", {}, dot(RUN[r.status][0]), title ?? r.name), el("span", { class: "m s" }, [RUN[r.status][1], r.bot === "claude" || !r.bot ? r.ran_on || MODEL[r.model]?.[0] : name(r.bot)].filter(Boolean).join(" · ")), el("span", {}, r.summary || (r.status === "started" ? "Working on it…" : "")), el("span", { class: "m s" }, title ? "" : when(r.at) + " ", web(r.watch) && el("a", { href: r.watch, target: "_blank", rel: "noreferrer", class: "m" }, "Open run")));
/** A foldout whose inside is only built once it is opened, so a long list stays quick. */
const lazy = (key, sum, body) => { const d = fold(key, sum); const fill = () => { if (d.open && d.childElementCount < 2) d.append(body()); }; d.addEventListener("toggle", fill); fill(); return d; };
/** A foldout that stays open when the page redraws. */
const fold = (key, sum, ...body) => { const d = el("details", { id: key, open: open.has(key) }, el("summary", {}, sum), ...body); d.addEventListener("toggle", () => (d.open ? open.add(key) : open.delete(key))); return d; };

/** Days and times to pick. `read` gives the schedule, or says what is missing. */
function whenPicker(w, label = "When") {
  w ??= { days: [1, 2, 3, 4, 5], monthday: 0, time: "08:00", tz: Intl.DateTimeFormat().resolvedOptions().timeZone };
  const pick = new Set(w.days), kind = el("select", {}, [["week", "On these days"], ["month", "Once a month"], ["none", "Only when I run it"]].map(([v, t]) => el("option", { value: v, selected: v === (w.monthday ? "month" : w.days.length ? "week" : "none") }, t)));
  const chips = el("div", { class: "days" }, DAY.map((d, i) => el("button", { type: "button", class: "day", "aria-pressed": String(pick.has(i)), "aria-label": d, onclick: (e) => { pick.has(i) ? pick.delete(i) : pick.add(i); e.currentTarget.setAttribute("aria-pressed", String(pick.has(i))); } }, d[0])));
  const date = el("input", { type: "number", min: "1", max: "28", value: String(w.monthday || 1) }), dated = el("label", { class: "s" }, "Day of the month", date), times = el("div", { class: "times" }), clock = (v) => el("input", { type: "time", value: v, "aria-label": "Time" });
  times.append(...[w.time || "08:00", ...(w.more ?? [])].sort().map(clock));
  const less = el("button", { class: "more s", type: "button", onclick: () => { times.lastChild.remove(); show(); } }, "Remove last"), timed = el("div", { class: "s" }, `Time, ${w.tz.split("/").pop().replaceAll("_", " ")}`, times, el("div", { class: "bar" }, el("button", { class: "more s", type: "button", onclick: () => { times.append(clock("12:00")); show(); } }, "Add a time"), less));
  const show = () => { chips.hidden = kind.value !== "week"; dated.hidden = kind.value !== "month"; timed.hidden = kind.value === "none"; less.hidden = times.childElementCount < 2; }; kind.onchange = show; show();
  return { nodes: [el("label", { class: "s" }, label, kind), chips, dated, timed], read: () => {
    const days = kind.value === "week" ? [...pick] : [], [time, ...more] = [...times.children].map((x) => x.value).filter(Boolean);
    if (kind.value === "week" && !days.length) throw Error("Pick at least one day.");
    if (kind.value !== "none" && !time) throw Error("Pick a time.");
    return { days, monthday: kind.value === "month" ? Number(date.value) : 0, time: time ?? "", more, tz: w.tz };
  } };
}
function jobForm(j) {
  const held = [...(j?.files ?? [])], shelf = el("div", { class: "shelf" }), draw = () => shelf.replaceChildren(...[chips(held, held, draw), el("button", { class: "btn", type: "button", disabled: held.length >= MOST, onclick: () => up.pick() }, icon("plus"), "Add files"), el("span", { class: "s m" }, `${held.length} of ${MOST}, up to 5 MB each. They go with every run.`)].filter(Boolean)), up = attach(held, draw); draw();
  const w = whenPicker(j?.when);
  const f = el("form", { class: "in form", onsubmit: act(async () => {
    const v = (k) => f.elements[k].value, when = w.read();
    const { id } = await api("job-save", { id: j?.id, name: v("name"), bot: v("bot"), model: j?.model, instructions: v("instructions"), context: v("context"), when, files: up.ids() });
    $("sheet")?.close(); await load();
  }, "Saved") }, field("Name", { name: "name", value: j?.name ?? "", required: true, maxlength: "80" }),
    el("label", { class: "s" }, "Bot", el("select", { name: "bot", required: true }, takers(j?.bot).map((b) => el("option", { value: b.id, selected: b.id === (j?.bot ?? takers().find((x) => canRun(x.id))?.id), disabled: b.id !== j?.bot && !canRun(b.id) }, b.name + (b.id === j?.bot || canRun(b.id) ? "" : " (not set up)"))))),
    w.nodes,
    el("label", { class: "s" }, "What it should do", el("textarea", { name: "instructions", rows: "8", required: true }, j?.instructions ?? "")),
    el("label", { class: "s" }, "Extra context", el("textarea", { name: "context", rows: "4", placeholder: "Anything it should know on every run, such as what you care about right now" }, j?.context ?? "")),
    el("div", { class: "s" }, "Files", shelf, up.input),
    el("div", { class: "bar" }, el("button", { class: "btn pri" }, j ? "Save" : "Add job"), j && el("button", { class: "btn", type: "button", onclick: act(async () => { if (confirm(`Delete ${j.name}? Its schedule and instructions are gone for good.`)) { await api("job-remove", { id: j.id }); $("sheet")?.close(); await load(); } }) }, "Delete")));
  return f;
}
const WAIT = () => (S.hub.state === "listening" || S.channels.some((c) => c.state === "listening") || B("duet")?.tested ? "Going to Duet now" : "Duet isn’t listening. It gets this when it is");
const out = (u, t, c) => (web(u) ? el("a", { href: u, target: "_blank", rel: "noreferrer", class: c }, t) : t);
/** Still yours to answer. Anything answered moves to Pending until its bot reports back. */
const waiting = () => S.queue.filter((i) => !["held", "queued", "started"].includes(i.answer?.status));

/** A post's text opens the post. Long ones end in "more", which unfolds the rest in place. */
function postText(p, url, key) {
  const max = 260, a = out(url, p.text, "said"), box = el("p", { class: "msg" }, a);
  if (p.text.length <= max + 60 || open.has(key)) return box;
  const set = (t) => (a.nodeType ? (a.textContent = t) : (box.textContent = t));
  set(p.text.slice(0, max).trimEnd() + "… ");
  box.append(el("button", { class: "more", type: "button", onclick: (e) => { open.add(key); e.currentTarget.remove(); set(p.text); } }, "more"));
  return box;
}
/** The last day something stays open. GitHub clears it the next morning. */
const expiry = (d) => { const left = Math.round((new Date(d + "T00:00") - new Date().setHours(0, 0, 0, 0)) / 864e5); return left < 0 ? "Expired, clearing tonight" : left === 0 ? "Expires today" : left === 1 ? "Expires tomorrow" : `Expires ${new Date(d + "T12:00").toLocaleDateString([], { month: "short", day: "numeric" })}`; };
const planCard = (i) => el("article", { class: "card" }, el("h3", {}, dot(i.rag), i.title), el("p", { class: "m s" }, `Planned by ${name(i.sentBy)}, ${n(i.suggestion.flow.stages.length, "stage")}`), i.suggestion.why && el("p", {}, i.suggestion.why), chain(stageRows(i.suggestion.flow.stages)), el("div", { class: "bar" }, el("button", { class: "btn pri", type: "button", onclick: () => planSheet(i) }, "Check and start")));
/** One queue item, ready to answer without opening anything else. */
function card(i) {
  if (i.suggestion?.flow) return planCard(i);
  const a = i.about ?? { recent: [], facts: [] }, p = a.post, w = i.words, key = `${i.agent}/${i.id}`, kept = edits.get(key) ?? {}, x = i.agent === "x-comments", reel = i.agent === "style-board", job = i.agent === "jobs", box = w.how !== "check" && i.draft;
  const keep = (k) => (e) => edits.set(key, { ...edits.get(key), [k]: e.target.value });
  const text = box && el("textarea", { rows: String(Math.max(3, Math.ceil(i.draft.length / 52))), "aria-label": `Text for ${a.person || i.title}` }, i.draft), subject = box && i.subject && el("input", { value: i.subject, "aria-label": "Subject" });
  if (text) { if (kept.text != null) text.value = kept.text; text.addEventListener("input", keep("text")); }
  if (subject) { if (kept.subject != null) subject.value = kept.subject; subject.addEventListener("input", keep("subject")); }
  const clip = () => navigator.clipboard.writeText(text.value);
  const send = (action, done) => i.can && act(async () => {
    if (action === "approve" && w.how === "copy") await clip();
    try { await api("decide", { agent: i.agent, id: i.id, action, text: text ? text.value : i.draft, subject: subject ? subject.value : i.subject }); edits.delete(key); } finally { await load(); }
    say(done);
  });
  const bin = tap("bin", "Delete", send("skip", "Added to Pending")), role = [a.role, a.company].filter(Boolean).join(", "), title = a.person || i.title;
  const name = el("h3", {}, dot(i.rag), out(reel ? a.url : a.profile, title));
  name.title = i.reason;
  // A summary helps while a role is new. Once its documents exist, you have already read it.
  const fact = (k) => a.facts.find(([f]) => f === k)?.[1], facts = a.facts.filter(([k]) => !["About", "Location", "Notes"].includes(k)), about = fact("Stage") === "Proposed" && fact("About");
  const many = S.queue.some((o) => o.agent === i.agent && o.sentBy !== i.sentBy);
  const sub = p ? [!x && a.profile && el("p", { class: "m s one" }, a.profile.replace(/^https?:\/\/(www\.)?|\/$/g, "")), el("p", { class: "m s" }, [x && p.handle && `@${p.handle}`, p.date].filter(Boolean).join(" · "))]
    : reel ? el("p", { class: "m s" }, i.title.replace(/^Keep (#\d+) \S+ [—-] (.*?)\??$/, "$1 $2"))
    : job ? el("p", { class: "s" }, a.company, el("span", { class: "m" }, [fact("Location"), many && i.sentBy && `sent by ${whose({ bot: i.sentBy })}`].filter(Boolean).map((t) => ` · ${t}`).join("")))
    : el("p", { class: "s" }, a.kind && el("strong", {}, a.kind), a.kind && role && " · ", role, a.thread && i.agent === "email-outreach" && ` · ${a.thread === "new" ? "new contact" : a.thread}`);
  const told = i.answer && el("p", { class: "note" }, `${{ ok: "Changed", waiting: "Needs you", failed: "Didn’t work" }[i.answer.status]}: ${i.answer.result}`);
  const count = el("span", { class: "m s num" }), tally = () => (count.textContent = p ? `${text.value.length}/${x ? 200 : 300}` : n(text.value.length, "character")), st = p?.stats ?? {};
  if (text) { tally(); text.addEventListener("input", tally); }
  const quick = [tap("check", { jobs: "Apply for me" }[i.agent] ?? "Approve", send("approve", "Added to Pending"), "yes"), w.manual && tap("pencil", "I applied myself", send("manual", "Added to Pending"))];
  return el("article", { class: "card" }, el("div", { class: "top" }, el("div", {}, job ? el("h3", {}, dot(i.rag), out(a.url, a.role || i.title)) : name, sub, !job && many && i.sentBy && el("p", { class: "m s" }, `Sent by ${whose({ bot: i.sentBy })}`)), el("div", { class: "acts" }, box ? bin : [quick, w.how === "check" && !reel ? tap("x", "Delete", send("skip", "Added to Pending")) : bin])),
    i.expires && el("p", { class: "m s" }, expiry(i.expires)), told, (reel ? i.blocked : i.check) && el("p", { class: "note" }, reel ? i.blocked : i.check),
    p && [postText(p, a.url, "more-" + key), el("div", { class: "stats m s" }, x ? [st.replies != null && el("span", {}, icon("reply"), st.replies.toLocaleString()), st.likes != null && el("span", {}, icon("heart"), st.likes.toLocaleString())] : [st.reactions != null && el("span", {}, n(st.reactions, "reaction")), st.comments != null && el("span", {}, n(st.comments, "comment"))])],
    job && [about && el("p", {}, about), el("dl", { class: "facts s" }, facts.map(([k, v]) => [el("dt", { class: "m" }, k), el("dd", {}, v)])),
      web(a.folder) && el("div", { class: "bar" }, link(a.folder, "Documents"))],
    a.recent.length > 0 && el("table", { class: "posts s" }, el("thead", {}, el("tr", {}, ["Date", "Type", "Post"].map((t) => el("th", { scope: "col" }, t)))), el("tbody", {}, a.recent.map((o) => el("tr", {}, el("td", {}, o.date), el("td", {}, o.kind), el("td", { class: "one" }, out(o.url, o.text || "Open")))))),
    !box && !reel && !job && i.draft && el("p", { class: "msg" }, i.draft), !a.person && !job && i.action && el("p", { class: "m s" }, i.action),
    box && el("div", { class: "edit" + (p ? " blue" : "") }, subject && el("div", { class: "subj" }, subject),
      p && el("div", { class: "kind" }, a.kind && el("span", { class: "pill" }, a.kind)), w.how === "copy" && tap("copy", "Copy and approve", i.can ? send("approve", "Copied, and added to Pending") : act(clip, "Copied"), "corner"), text,
      el("div", { class: "foot" + (w.how === "send" ? "" : " end") }, count, w.how === "send" && tap("send", "Approve", send("approve", "Added to Pending")))));
}
const whose = (i) => name(i.bot);
/** Just enough markdown for logs and reports: paragraphs, lists, headings, links and tables. Only ever makes text, never raw HTML. */
function md(text) {
  const inline = (t) => t.split(/(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\(https?:\/\/[^\s)]+\)|https?:\/\/[^\s<>)\]]*[^\s<>)\].,;:!?])/).map((x) => {
    const a = x.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/);
    return x.startsWith("**") && x.length > 4 ? el("strong", {}, inline(x.slice(2, -2))) : /^`[^`]+`$/.test(x) ? x.slice(1, -1) : a ? out(a[2], a[1]) : /^https?:\/\/\S+$/.test(x) ? out(x, x) : x;
  }), all = [], lines = text.split("\n"), cells = (l) => l.trim().replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map((c) => c.trim().replaceAll("\\|", "|"));
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i], li = line.match(/^(\s*)(?:[-*+]|(\d+)[.)]) +(.*)/), h = line.match(/^(#+) +(.*)/);
    if (/^\s*\|/.test(line) && /^\s*\|?[\s:|-]*-[\s:|-]*$/.test(lines[i + 1] ?? "")) {
      const top = cells(line), rows = [];
      for (i += 2; /^\s*\|/.test(lines[i] ?? ""); i++) rows.push(cells(lines[i]));
      i--;
      all.push(el("div", { class: "grid" }, el("table", {}, el("thead", {}, el("tr", {}, top.map((c) => el("th", { scope: "col" }, inline(c))))), el("tbody", {}, rows.map((r) => el("tr", {}, top.map((_, k) => el("td", {}, inline(r[k] ?? "")))))))));
    } else if (li) {
      const kind = li[2] ? "nums" : "dots", deep = li[1].length > 1;
      if (all.at(-1)?.tagName !== "UL" || (!deep && !all.at(-1).classList.contains(kind))) all.push(el("ul", { class: kind }));
      all.at(-1).append(el("li", { ...(deep && { style: "margin-left:18px" }), ...(li[2] && { "data-n": li[2] + "." }) }, inline(li[3])));
    } else if (h) all.push(el("p", { class: h[1].length < 3 ? "h" : "h s" }, inline(h[2])));
    else if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) all.push(el("hr"));
    else if (line.trim()) all.push(el("p", {}, inline(line.replace(/^\s*> ?/, ""))));
  }
  return all;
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
/** The agent a job runs, when it runs one from your agents repo. */
const agentOf = (j) => j.origin?.startsWith("agent:") && S.agents.find((a) => a.name === j.origin.slice(6));
/** The always-on agents, and the bot that has the work now. Only these are offered for a schedule. */
const takers = (now = "") => S.bots.filter((b) => b.runs || b.id === now);
const canRun = (id) => ready().some((b) => b.id === id);
const REACH = { yes: ["green", "signed in"], read: ["amber", "can only read"], no: ["red", "no login"], "?": ["", "not checked"] };
/** What a bot is missing for an agent, going by what it has said so far. */
const lacks = (bot, a) => (a.needs ?? []).filter((x) => { const c = S.logins[bot]?.apps[x.app]; return c === "no" || (c === "read" && x.write); }).map((x) => x.app);
/** An agent's schedules as they stand, from this app if it keeps them, else from the agents repo. */
function slots(a) {
  const mine = S.jobs.filter((j) => j.origin === "agent:" + a.name);
  if (mine.length) return mine.map((j) => ({ name: j.name, when: j.when }));
  return S.slots[a.name]?.length ? S.slots[a.name].map((x) => ({ name: x.name || a.name, when: x.when, lost: !x.when })) : [{ name: a.name, when: { days: [], monthday: 0, time: "", tz: "America/Toronto" } }];
}
/** Pick who runs an agent and when. Nothing is sent until the button at the end. */
/** `plan` is a schedule picked on the page, so it only needs confirming here. */
function switchSheet(a, to = a.bot, plan = slots(a), turnOn = true) {
  const kept = S.jobs.some((j) => j.origin === "agent:" + a.name), body = el("div", { class: "switch" });
  const pickers = plan.map((x) => whenPicker(x.when ?? undefined, plan.length > 1 || x.name !== a.name ? x.name : "When")), on = el("input", { type: "checkbox", checked: turnOn });
  const read = () => plan.map((x, k) => ({ name: x.name, when: pickers[k].read() }));
  const bot = el("select", { "aria-label": `Bot for ${a.name}`, onchange: (e) => { to = e.target.value; draw(); } }, takers(a.bot).map((b) => { const miss = b.id === a.bot ? [] : lacks(b.id, a); return el("option", { value: b.id, selected: b.id === to, disabled: b.id !== a.bot && (!canRun(b.id) || miss.length > 0) }, [b.name, b.id === a.bot ? " (now)" : !canRun(b.id) ? " (not set up)" : miss.length ? ` (no ${miss.join(", ")} login)` : ""].join("")); }));
  const info = el("div"), sent = el("div"), go_ = el("button", { class: "btn pri", type: "button", onclick: act(async () => {
    const r = await api("switch", { agent: a.name, to, slots: read(), on: on.checked });
    forget(a.name); $("sheet")?.close(); await load();
    say(r.status === "done" ? `${a.name} runs on ${name(to)}` : r.status === "checking" ? `Asked ${name(to)} to get ready` : `Waiting for ${name(a.bot)} to stop`);
  }) });
  const peek = async () => {
    sent.replaceChildren();
    let p; try { p = await api("switch-preview", { agent: a.name, to, slots: read() }); } catch { return; }
    sent.replaceChildren(...[p.ready && fold("sent-ready", el("h3", { class: "m" }, `1. What ${name(to)} is sent`), el("pre", {}, p.ready)), p.stop && fold("sent-stop", el("h3", { class: "m" }, `${p.ready ? "2" : "1"}. What ${name(a.bot)} is sent`), el("pre", {}, p.stop)), p.stops && el("p", { class: "note" }, `Claude can’t switch off its own task. You’ll be asked to turn off ${p.stops}.`),
      !p.ready && !p.stop && !p.stops && el("p", { class: "m s" }, "Nothing has to be sent, so this uses no tokens.")].filter(Boolean));
  };
  const draw = () => {
    const same = to === a.bot, log = S.logins[to], open_ = (a.needs ?? []).some((x) => log?.apps[x.app] === "?");
    info.replaceChildren(...[(a.needs ?? []).length > 0 && el("ul", { class: "logins" }, a.needs.map((x) => { const [c, t] = REACH[log?.apps[x.app] ?? "?"]; return el("li", {}, dot(c), x.app, el("span", { class: "m s" }, ` ${x.write ? "read and write" : "read"}, ${t}`)); })),
      !same && open_ && el("p", { class: "m s" }, `${name(to)} checks the ones marked “not checked” before anything moves.`), !same && a.botFiles?.includes(to) && el("p", { class: "m s" }, `It has its own instructions for this agent already.`)].filter(Boolean));
    go_.textContent = same ? (kept ? "Save the schedule" : "Move the schedule here") : `Switch to ${name(to)}`; peek();
  };
  body.append(el("label", { class: "s" }, "Run by", bot), info, plan.some((x) => x.lost) ? el("p", { class: "note" }, "Your agents repo doesn’t give an exact time for this one, so pick it here.") : "", ...pickers.flatMap((p) => p.nodes), el("label", { class: "tick s" }, on, "Switch the schedule on when it’s ready"),
    !kept && a.bot === to ? el("p", { class: "m s" }, "Control Center then keeps the schedule and starts the bot each time.") : "", sent, el("div", { class: "bar" }, go_, el("button", { class: "btn", type: "button", onclick: () => $("sheet").close() }, "Cancel")));
  sheet(a.name, a.bot === to ? "Who runs it, and when" : `Move it from ${name(a.bot)} to ${name(to)}?`, body); draw();
}
/** Where a switch has got to, and what you can do about it. */
function moveLine(m) {
  const was = name(m.from), next = name(m.to), step = (what, done) => change("switch-step", { id: m.id, what }, done), asked = m.sent?.status, off = ["failed", "waiting"].includes(asked);
  const [c, text] = m.status === "checking" ? [asked === "failed" ? "red" : "amber", asked === "failed" ? `${next} never answered. Cancel and try again` : `1 of 2: ${next} is getting ready. ${was} still runs it`] : m.status === "notes" ? ["red", `${next} wrote how it will run this. Approve it and the switch goes on`]
    : m.status === "stopping" ? [off || !m.change ? "red" : "amber", m.note || (off ? `${was} didn’t confirm: ${m.sent.note}` : `2 of 2: waiting for ${was} to switch its own schedule off`)] : ["red", `Didn’t move to ${next}. ${m.note}`];
  return el("div", { class: "move" }, el("p", { class: "s" }, dot(c), text), el("div", { class: "bar" },
    m.status === "notes" && el("button", { class: "btn", type: "button", onclick: () => review("agent-fixes") }, "Open it"),
    m.status === "stopping" && !m.change && el("button", { class: "btn", type: "button", onclick: step("go", "Switched") }, "It’s off"),
    m.status === "stopping" && m.change && [off && el("button", { class: "btn", type: "button", onclick: step("again", "Asked again") }, "Ask again"), el("button", { class: "btn", type: "button", onclick: (e) => confirm(`Move it now? If ${was}’s own schedule is still on, ${m.agent} could run twice. ${was} still gets the message to stop.`) && step("go", "Switched")(e) }, "Don’t wait")],
    el("button", { class: "btn", type: "button", onclick: step("cancel", m.status === "blocked" ? "Cleared" : "Cancelled") }, m.status === "blocked" ? "OK" : "Cancel")));
}
const EVERY = [0, 1, 2, 3, 4, 5, 6], LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const sameDays = (a, b) => a.length === b.length && a.every((d) => b.includes(d));
/** How often something runs, in the words of the dropdown. */
const REPEAT = [["Every day", EVERY], ["Weekdays", [1, 2, 3, 4, 5]], ["Mon, Wed, Fri", [1, 3, 5]], ["Tuesday to Saturday", [2, 3, 4, 5, 6]]];
/**
 * Everything that runs, once each, whoever keeps its schedule. `kept` is this app's own job. `old` is a schedule a bot
 * still keeps. With neither, the agent only runs when you ask.
 */
/** Every job shows the same way as its folder in the agents repo: small letters, with dashes. */
const plainName = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
function lines() {
  const out = [], used = new Set(), others = [...S.routines, ...S.noted], newest = (...l) => l.filter((x) => x && typeof x.at === "string" && x.at).sort((a, b) => b.at.localeCompare(a.at))[0];
  const state = (on, last, when_) => last?.status === "started" || last?.status === "queued" ? "run" : !on ? (when_ ? "off" : last?.status === "failed" ? "red" : "ask") : !last ? "amber" : ["failed"].includes(last.status) ? "red" : ["missed", "silent", "waiting"].includes(last.status) ? "amber" : "green";
  const add = (x) => out.push({ ...x, state: x.move?.status === "blocked" ? "red" : state(x.on, x.last, x.when && (x.when.days.length || x.when.monthday)) });
  for (const a of S.agents.filter((x) => x.home)) {
    const mine = S.jobs.filter((j) => j.origin === "agent:" + a.name), move = S.moves.find((m) => m.agent === a.name && m.status !== "done"), ran = S.runs.find((r) => r.agent === a.name);
    const own = mine.length ? mine.map((j) => ({ title: j.name, kept: j, when: j.when, on: j.on, last: newest(S.jobRuns.find((r) => r.job === j.id), mine.length === 1 && ran) }))
      : slots(a).map((x) => {
        // A bot may have reported more than one schedule for the same thing. The one that is on, and ran last, speaks for them.
        const all = others.filter((r) => r.bot === a.bot && !used.has(r.id) && (r.agent ? r.agent === a.name && plainName(r.slot) === plainName(x.name) : plainName(r.name) === plainName(x.name))).sort((y, z) => z.enabled - y.enabled || (z.lastRun || "").localeCompare(y.lastRun || "")), old = all[0];
        for (const r of all) used.add(r.id);
        const demand = !S.slots[a.name]?.length, bad = old?.lastStatus && !["succeeded", "ok", "running"].includes(old.lastStatus);
        return { title: x.name, old, also: all.slice(1), when: x.when, words: x.lost ? old?.schedule || a.runs : "", on: !demand && old?.enabled !== false, last: newest(old?.lastRun && { at: old.lastRun, status: bad ? "failed" : "ok" }, slots(a).length === 1 && ran) };
      });
    own.forEach((x, k) => add({ ...x, agent: a, bot: a.bot, move, first: k === 0, many: own.length, key: `${a.name}/${x.title}` }));
  }
  for (const j of S.jobs.filter((x) => !x.origin?.startsWith("agent:") && x.origin !== "once")) add({ title: j.name, kept: j, bot: j.bot, when: j.when, on: j.on, last: S.jobRuns.find((r) => r.job === j.id), first: true, many: 1, key: j.id });
  return out;
}
const STATE = { red: ["red", "Failed"], amber: ["amber", "No run reported"], green: ["green", "Ran"], run: ["new", "Running"], off: ["", "Paused"], ask: ["", "On demand"] };
/** Starts something now, with anything you want to add for that one run. */
function runSheet(x) {
  const b = name(x.bot), note = el("textarea", { rows: "5", "aria-label": "Anything to add for this run?", placeholder: "For example: only look at Toronto companies this time" }), direct = x.old && x.bot !== "claude" && steer(x.old);
  sheet(`Run ${x.agent?.name ?? x.title}`, `${b} does it, and it counts toward your ${b} plan.`, el("label", { class: "s" }, "Anything to add for this run? You can leave it empty.", note), el("div", { class: "bar" }, el("button", { class: "btn pri", type: "button", onclick: act(async () => {
    if (x.kept) await api("job-run", { id: x.kept.id, note: note.value });
    else if (direct) await api("change", { id: x.old.id, action: "run", detail: note.value });
    else await api("say", { to: [x.bot], agent: x.agent?.name ?? "", text: [`Run ${x.agent?.name ?? x.title} now.`, note.value.trim()].filter(Boolean).join("\n\n") });
    $("sheet")?.close(); await load(); say(x.bot === "claude" ? "Started" : `${b} will pick it up`);
  }) }, "Run now"))).querySelector("textarea").focus();
}
/** Whether a bot that keeps its own schedule can be told to change it from here. */
const steer = (r) => { const b = B(r.bot); if (!b || r.bot === "claude") return false; const ch = S.channels.find((c) => c.name === r.channel); return r.bot === "duet" ? !!ch && !!(S.hub.tested || ch.tested) : !!b.tested; };
/** Tabs inside a sheet. `all` is [key, label, count, what it shows]. */
function tabs(label, all, now_, turn, ...more) {
  const row = el("div", { role: "tablist", "aria-label": label, onkeydown: (e) => { const at = all.findIndex(([k]) => k === now_), to = { ArrowRight: at + 1, ArrowLeft: at - 1 }[e.key]; if (to !== undefined) { turn(all[(to + all.length) % all.length][0]); $("sheet").querySelector("[aria-selected=true]")?.focus({ preventScroll: true }); } } },
    all.map(([k, t_, c]) => el("button", { type: "button", role: "tab", id: "tab-" + k, "aria-controls": "tab-body", "aria-selected": String(k === now_), tabindex: k === now_ ? "0" : "-1", onclick: () => turn(k) }, t_, c > 0 && el("span", { class: "s m" }, c.toLocaleString()))));
  return [el("div", { class: "tabs2" }, row, more), el("div", { class: "fill", role: "tabpanel", id: "tab-body", "aria-labelledby": "tab-" + now_ }, [all.find(([k]) => k === now_)[3]()].flat(4).filter(Boolean))];
}
const facts = (rows) => el("dl", { class: "facts s" }, rows.filter((r) => r?.[1]).map(([k, v]) => [el("dt", { class: "m" }, k), el("dd", {}, v)]));
const runItem = (y) => el("li", {}, el("p", { class: "s" }, dot(RUN[y.status]?.[0] ?? ""), `${RUN[y.status]?.[1] ?? y.status}, ${when(y.at)}`, y.who && el("span", { class: "m" }, ` · ${y.who}`), web(y.watch) && [" ", el("a", { href: y.watch, target: "_blank", rel: "noreferrer", class: "m" }, "Open run")]), y.summary && el("p", { class: "s m" }, y.summary));
/** Everything about one schedule: what it does and how, its runs, what changed, and its settings. */
function lineSheet(x, tab = "about", back = null) {
  const again = () => lineSheet(lines().find((y) => y.key === x.key) ?? x, tab, back), a = x.agent, j = x.kept, r = x.old, its = stacks().find((g) => a && g.at.has(a.name));
  const title_ = a && x.many === 1 ? a.name : plainName(x.title), runs = j ? S.jobRuns.filter((y) => y.job === j.id) : a ? S.runs.filter((y) => y.agent === a.name) : [], timed = x.when && (x.when.days.length || x.when.monthday);
  const about_ = () => [el("p", {}, a?.description || j?.instructions || ""),
    facts([["Run by", name(x.bot)], ["Runs", j ? j.schedule : x.words || (timed ? a?.runs.replaceAll('"', "") : "When you ask")], ["Last run", x.last?.at && `${RUN[x.last.status]?.[1] ?? "Ran"}, ${when(x.last.at)}`], ["Next run", x.on && (j?.next || r?.nextRun) && when(j?.next || r.nextRun)],
      its && ["Part of", el("button", { class: "more s", type: "button", onclick: () => stackSheet(its) }, `Stage ${its.at.get(a.name)} of ${its.title}`)]]), a && flowPart(a, again)];
  const runs_ = () => [runs.length ? el("ul", { class: "things" }, runs.slice(0, 12).map(runItem)) : el("p", { class: "m" }, "No runs reported yet."),
    j?.problems.length > 0 && el("div", {}, el("h3", {}, "It is told about these on every run"), el("ul", {}, j.problems.map((p) => el("li", { class: "s" }, dot(p.state === "fix holding" ? "green" : "red"), p.what, p.fix && el("span", { class: "m" }, ` Fix: ${p.fix}`)))))];
  // What changed comes from GitHub, so it is fetched only when this is opened.
  const log = () => { const box = el("div", {}, el("p", { class: "m" }, "Reading GitHub…")); api("history?agent=" + encodeURIComponent(a.name)).then((l) => box.replaceChildren(l.length ? el("ul", { class: "things" }, l.map((c) => el("li", {}, el("p", { class: "s" }, out(c.url, c.what)), el("p", { class: "s m" }, when(c.at))))) : el("p", { class: "m" }, "Nothing has changed yet."))).catch((e) => box.replaceChildren(el("p", { class: "m" }, e.message))); return box; };
  const set = () => [j?.bot === "claude" && el("label", { class: "s" }, "Model", el("select", { onchange: (e) => { const m = e.target.value; act(() => api("job-save", { id: j.id, model: m }), `Runs on ${MODEL[m][0]} from now on`)().then(load); } }, Object.entries(MODEL).map(([k, [t_]]) => el("option", { value: k, selected: j.model === k }, t_)))),
    x.also?.length > 0 && el("p", { class: "note" }, `${name(x.bot)} has ${x.also.length + 1} schedules for this: ${[r, ...x.also].map((y) => `${y.name}${y.enabled ? "" : " (off)"}`).join(", ")}. If they do the same work, switch the extra ones off there.`),
    r?.noted && el("p", { class: "m s" }, `This comes from your agents repo. ${name(r.bot)} hasn’t reported it, so this app can’t tell whether it is on.`),
    r && control(r),
    !x.on && x.state !== "run" && canRun(x.bot) && el("div", { class: "bar" }, el("button", { class: "btn", type: "button", onclick: () => runSheet(x) }, "Run once now")),
    a ? el("div", { class: "bar" }, el("button", { class: "btn", type: "button", onclick: () => switchSheet(a) }, "Change bot or schedule"), a.home && link(`https://github.com/${S.repo}/blob/main/${a.home}`, "Edit its instructions")) : j && jobForm(j), web(B(x.bot)?.home) && !j && el("div", { class: "bar" }, link(B(x.bot).home, `Open ${name(x.bot)}`))];
  const all = [["about", "Summary", 0, about_], ["runs", "Latest runs", 0, runs_], a?.home && ["log", "Change log", 0, log], ["set", "Settings", 0, set]].filter(Boolean), id = a?.name ?? plainName(x.title);
  const d = listSheet([title_, editFace(id, AGENT, "big2")], [a && a.name !== title_ && a.name, name(x.bot), STATE[x.state][1].toLowerCase()].filter(Boolean).join(", "), () => tabs(x.title, all, tab, (k) => { tab = k; $("sheet").redraw(true); }));
  d.classList.add("broad"); d.still = true; if (back) backTo(...back);
}

// Jobs that go through several stages ---------------------------------------------------
/** How far along each job in a group is: 1 for where it starts. Two that start from the same place share a number. */
function stagesOf(g) {
  const by = new Map(g.map((a) => [a.name, a])), at = new Map();
  const deep = (n, seen = []) => { if (at.has(n)) return at.get(n); const up = (by.get(n).flow?.after ?? []).filter((a) => by.has(a) && !seen.includes(a) && a !== n), d = up.length ? 1 + Math.max(...up.map((a) => deep(a, [...seen, n]))) : 1; if (!seen.length) at.set(n, d); return d; };
  for (const a of g) deep(a.name);
  return at;
}
/** The agents that hand their work on to each other, going by "after" in their instructions. */
function stacks() {
  return trees(S.agents.filter((a) => a.home).map((a) => ({ name: a.name, after: a.flow?.after ?? [], a }))).filter((g) => g.length > 1).map((g) => {
    const list = g.map((x) => x.a), at = stagesOf(list), most = Math.max(...at.values());
    list.sort((x, y) => at.get(x.name) - at.get(y.name) || x.name.localeCompare(y.name));
    // It is named after where the work starts and where it ends up.
    const before = (n) => { const a = list.find((x) => x.name === n), up = (a.flow?.after ?? []).filter((x) => at.has(x)).sort((x, y) => at.get(y) - at.get(x))[0]; return up && at.get(up) < at.get(n) ? before(up) : n; }, last = list.find((a) => at.get(a.name) === most).name;
    return { key: "stack-" + list[0].name, title: `${before(last)} to ${last}`, list, at, most };
  });
}
/** Numbered stages down the side, joined by a line. */
const chain = (rows) => el("ol", { class: "chain" }, rows.map(([no, tone, ...kids]) => el("li", { class: tone ?? "" }, el("span", { class: "no" }, no), el("div", {}, kids))));
/** What a run of each stage came to. */
const stageRows = (stages, run = null) => stages.map((s, k) => {
  const r = run?.runs[k], here = run && run.step === k, live = here && run.status === "running", tone = !run ? "" : here && run.status === "stuck" ? "red" : here && run.status === "asking" ? "amber" : live ? "new" : r?.status === "ok" || run.step > k || run.status === "done" ? "green" : "";
  return [k + 1, tone, el("p", {}, face(s.bot, BOT, "tiny"), el("strong", {}, s.title), el("span", { class: "s m" }, ` ${name(s.bot)}`)), s.ask && !run && el("p", { class: "s m" }, "Waits for your OK before it starts"),
    run && el("p", { class: "s " + (tone === "red" ? "err" : "m") }, live ? (r?.status === "queued" ? `Waiting for ${name(s.bot)}` : "Working on it") : here && run.status === "asking" ? "Waits for your OK" : here && run.status === "stuck" ? run.note : r?.summary || (run.step > k ? "Skipped" : "Not started"))];
});
/** One group of agents, as a whole. */
function stackSheet(g, tab = "about") {
  const jobs = flowJobs(), names = new Set(g.list.map((a) => a.name)), runs = S.runs.filter((r) => names.has(r.agent)).map((r) => ({ ...r, who: r.agent })), mine = lines().filter((x) => names.has(x.agent?.name)), open_ = (a) => { const x = mine.find((y) => y.agent === a); if (x) lineSheet(x, "about", [`multi-stage: ${g.title}`, () => stackSheet(g, tab)]); };
  const all = [["about", "Summary", 0, () => [el("p", { class: "m" }, `${n(g.list.length, "job")} that hand their work on, in ${n(g.most, "stage")}.`),
      chain(g.list.map((a) => [g.at.get(a.name), "", el("button", { class: "jump", type: "button", onclick: () => open_(a) }, a.name), el("p", { class: "s m" }, `${name(a.bot)}. ${a.description}`)])),
      bigPart(jobs.filter((j) => names.has(j.name)), g.list[0].name)]],
    ["runs", "Latest runs", 0, () => (runs.length ? el("ul", { class: "things" }, runs.slice(0, 20).map(runItem)) : el("p", { class: "m" }, "No runs reported yet."))],
    ["set", "Settings", 0, () => [el("p", { class: "m s" }, "Each job keeps its own bot and time. Open one to change it. What follows what comes from the “after” line in its instructions."), el("div", { class: "box flat" }, g.list.map((a) => el("button", { class: "ask-row in-box", type: "button", onclick: () => open_(a) }, face(a.name), el("span", {}, el("strong", {}, a.name), el("span", { class: "s m" }, [name(a.bot), a.runs.replaceAll('"', "")].filter(Boolean).join(", "))), icon("link"))))]]];
  const d = listSheet([`multi-stage: ${g.title}`, face("multi-stage", AGENT, "big2")], "", () => tabs(g.title, all, tab, (k) => { tab = k; $("sheet").redraw(true); }));
  d.classList.add("broad"); d.still = true;
}
/** One multi-stage job you made here, as a whole. */
function flowSheet(f, tab = "about") {
  const runs = S.flowRuns.filter((r) => r.flow === f.id), all = [["about", "Summary", 0, () => [facts([["Runs", f.schedule], ["Next run", f.on && f.next && when(f.next)], ["Last run", runs[0] && `${CHAIN[runs[0].status][1]}, ${when(runs[0].at)}`]]), chain(f.stages.map((s, k) => [k + 1, "", el("p", {}, face(s.bot, BOT, "tiny"), el("strong", {}, s.title), el("span", { class: "s m" }, ` ${name(s.bot)}`)), s.ask && el("p", { class: "s m" }, "Waits for your OK before it starts"), el("p", { class: "s m pre" }, s.what)])), chips(f.files ?? []),
      el("div", { class: "bar" }, el("button", { class: "btn", type: "button", onclick: act(async () => { await api("flow-run", { id: f.id }); $("sheet")?.close(); await load(); }, "Started") }, "Run once now"))]],
    ["runs", "Latest runs", runs.length, () => (runs.length ? el("div", { class: "box flat" }, runs.map((r) => el("button", { class: "ask-row in-box", type: "button", onclick: () => chainSheet(r) }, el("span", { class: "no" }, `${Math.min(r.step + 1, r.stages.length)}/${r.stages.length}`), el("span", {}, el("strong", {}, CHAIN[r.status][1]), el("span", { class: "s m" }, when(r.at))), dot(CHAIN[r.status][0])))) : el("p", { class: "m" }, "It hasn’t run yet."))],
    ["set", "Settings", 0, () => [chainForm({ ...f, edit: true }), el("div", { class: "bar" }, el("button", { class: "btn", type: "button", onclick: act(async () => { if (confirm(`Delete ${f.name}? Its stages and schedule are gone for good.`)) { await api("flow-remove", { id: f.id }); $("sheet")?.close(); await load(); } }) }, "Delete"))]]];
  const d = listSheet([`multi-stage: ${plainName(f.name)}`, face("multi-stage", AGENT, "big2")], f.on ? "On" : "Paused", () => tabs(f.name, all, tab, (k) => { tab = k; $("sheet").redraw(true); }));
  d.still = true;
}
const CHAIN = { running: ["new", "Running"], asking: ["amber", "Waits for your OK"], stuck: ["red", "Stopped, needs you"], done: ["green", "Finished"], stopped: ["", "You stopped it"] };
/** One run of a multi-stage job: how far it is, and what you can do about it. */
function chainSheet(r) {
  const s = r.stages[r.step], key = "chain/" + r.id, note = el("textarea", { rows: "2", "aria-label": "Anything to add for this stage?", placeholder: "Anything to add for this stage? (optional)" }); note.value = edits.get(key)?.text ?? ""; note.addEventListener("input", () => edits.set(key, { text: note.value }));
  const go_ = (what, label, done, cls = "btn", sure = "") => el("button", { class: cls, type: "button", onclick: act(async () => { if (sure && !confirm(sure)) return; try { await api("flow-step", { id: r.id, what, note: ["go", "again"].includes(what) ? note.value : "" }); edits.delete(key); } finally { await load(); } $("sheet")?.close(); say(done); }) }, label);
  sheet([plainName(r.name), face("multi-stage", AGENT, "big2")], `${CHAIN[r.status][1]}, started ${when(r.at)}`, chain(stageRows(r.stages, r)),
    r.status === "asking" && el("p", {}, el("span", { class: "m" }, "Next: "), s.what), ["asking", "stuck"].includes(r.status) && note,
    !["done", "stopped"].includes(r.status) && el("div", { class: "bar" }, r.status === "asking" && go_("go", `Start stage ${r.step + 1}`, "Started", "btn blue"), r.status === "stuck" && [go_("again", "Try again", "Started again", "btn blue"), r.step + 1 < r.stages.length && go_("skip", "Skip this stage", "Skipped", "btn", `Skip “${s.title}” and go on without it?`)], go_("stop", "Stop the job", "Stopped", "btn", `Stop ${r.name}? What is done so far is kept.`)),
    S.reports.some((x) => x.agent.startsWith(`${r.name}, stage `)) && el("button", { class: "more s", type: "button", onclick: () => { leave("reports"); } }, "See what it made in Reports"));
}
/** Changes you have made on a line but not saved. Nothing reaches a bot until you press Save. */
const drafts = new Map();
const forget = (agentName) => { for (const k of drafts.keys()) if (k.split("/")[0] === agentName) drafts.delete(k); };
const sameWhen = (a, b) => JSON.stringify(a && [a.days, a.monthday, a.time, a.more ?? []]) === JSON.stringify(b && [b.days, b.monthday, b.time, b.more ?? []]);
function stage(x, k, v) {
  const d = { ...drafts.get(x.key), [k]: v };
  if (k === "when" ? sameWhen(v, x.when) : v === x[k]) delete d[k];
  Object.keys(d).length ? drafts.set(x.key, d) : drafts.delete(x.key);
  go("schedules");
}
/** Saves one line. What this app keeps changes quietly. Anything a bot has to be told opens first, so you see the message. */
async function saveLine(x) {
  const d = drafts.get(x.key) ?? {}, a = x.agent, j = x.kept, to = d.bot ?? x.bot, fire_ = async (path, body) => { await api(path, body); };
  if (j && (to === x.bot || !a)) {
    if (d.when || to !== x.bot) await fire_("job-save", { id: j.id, name: j.name, bot: to, model: j.model, instructions: j.instructions, context: j.context, when: d.when ?? j.when });
    if (d.on !== undefined) await fire_("job-turn", { id: j.id, on: d.on });
  } else if (!d.when && to === x.bot && x.old && steer(x.old)) await fire_("change", { id: x.old.id, action: d.on ? "resume" : "pause" });
  else if (a) { const all = lines().filter((y) => y.agent === a), ons = new Set(all.map((y) => drafts.get(y.key)?.on ?? y.on)); if (ons.size > 1 && all.some((y) => drafts.get(y.key)?.on !== undefined)) throw new Error("This moves all of its schedules together. Undo the pause, save the move, then pause the one you want."); return switchSheet(a, to, all.map((y) => { const w = drafts.get(y.key)?.when ?? y.when; return { name: y.title, when: w, lost: !w }; }), all.some((y) => drafts.get(y.key)?.on ?? y.on)); }
  drafts.delete(x.key); await load(); say(x.old && !j ? `${name(x.bot)} will ${d.on ? "resume" : "pause"} it` : "Saved");
}
/** One schedule on one line: how it is doing, who runs it, how often, when, and pause or run. */
function line(x) {
  const a = x.agent, j = x.kept, d = drafts.get(x.key), w = d?.when ?? x.when, bot = d?.bot ?? x.bot, on = d?.on ?? x.on, timed = w && (w.days.length || w.monthday), busy = !!x.move && x.move.status !== "blocked";
  const [c, word] = STATE[x.state], last = x.last?.at ? `${x.state === "run" ? "Started" : RUN[x.last.status]?.[1] ?? "Ran"} ${when(x.last.at)}` : word;
  const more = () => (a ? switchSheet(a, bot) : lineSheet(x)), base = w ?? { days: EVERY, monthday: 0, time: "08:00", tz: "America/Toronto" }, put = (next) => stage(x, "when", next);
  const who = x.first && el("select", { "aria-label": `Bot that runs ${a?.name ?? x.title}`, disabled: busy || (!a && !j), onchange: (e) => stage(x, "bot", e.target.value) },
    takers(x.bot).map((b) => { const miss = b.id === x.bot || !a ? [] : lacks(b.id, a); return el("option", { value: b.id, selected: b.id === bot, disabled: b.id !== x.bot && (!canRun(b.id) || miss.length > 0) }, b.name + (b.id === x.bot ? "" : !canRun(b.id) ? " (not set up)" : miss.length ? ` (no ${miss.join(", ")})` : "")); }));
  const plain = [...REPEAT, ...LONG.map((t, k) => [t + "s", [k]])], at = timed && !w.monthday ? plain.findIndex(([, l]) => sameDays(l, w.days)) : -1, now_ = !w ? "set" : !timed ? "none" : w.monthday ? "month" : at >= 0 ? String(at) : "own", opt = ([t], k) => el("option", { value: String(k), selected: now_ === String(k) }, t);
  const often = (a || j) ? el("select", { "aria-label": `How often ${x.title} runs`, disabled: busy, onchange: (e) => { const v = e.target.value; if (v === "custom") { e.target.value = now_; return more(); } put(v === "none" ? { ...base, days: [], monthday: 0, more: [] } : v === "month" ? { ...base, days: [], monthday: 1, time: base.time || "08:00" } : { ...base, days: plain[v][1], monthday: 0, time: base.time || "08:00" }); } },
    now_ === "set" && el("option", { value: "set", selected: true, disabled: true }, "No exact time"), now_ === "own" && el("option", { value: "own", selected: true }, w.days.map((k) => DAY[k]).join(", ")), plain.slice(0, 4).map(opt), el("optgroup", { label: "Once a week" }, plain.slice(4).map((p, k) => opt(p, k + 4))), el("option", { value: "month", selected: now_ === "month" }, w?.monthday ? `Monthly, on day ${w.monthday}` : "Once a month"), el("option", { value: "none", selected: now_ === "none" }, "Only when I run it"), el("option", { value: "custom" }, "Custom…")) : el("span", { class: "s m" }, x.words);
  const clock = !timed ? null : w.more?.length ? el("button", { class: "btn", type: "button", onclick: more, title: [w.time, ...w.more].join(", ") }, `${w.more.length + 1} times a day`) : el("input", { type: "time", value: w.time, "aria-label": `Time ${x.title} runs`, disabled: busy, onkeydown: (e) => e.key === "Enter" && e.target.blur(), onblur: (e) => { const v = e.target.value; if (v && v !== w.time) put({ ...w, time: v }); } });
  const asked = x.old && S.changes.find((y) => y.routine === x.old.id && ["queued", "started"].includes(y.status)), canFlip = j ? timed : x.old ? steer(x.old) || a : a && x.on;
  const ready_ = d && el("div", { class: "unsaved" }, el("span", { class: "s" }, dot("new"), "Not saved"), el("div", { class: "bar" }, el("button", { class: "btn", type: "button", onclick: () => { drafts.delete(x.key); go("schedules"); } }, "Undo"), el("button", { class: "btn pri", type: "button", "aria-label": `Save ${x.title}`, onclick: act(() => saveLine(x)) }, "Save")));
  return el("div", { class: `ln${x.many > 1 && !x.first ? " sub" : ""}${x.state === "off" ? " off" : ""}${d ? " edited" : ""}` },
    el("button", { class: "ln-n", type: "button", onclick: () => lineSheet(x) }, x.first ? face(a?.name ?? plainName(x.title)) : el("span", { class: "face none" }), el("span", {}, el("strong", {}, a && x.many === 1 ? a.name : plainName(x.title)), el("span", { class: "s m" }, dot(c), [a && x.many > 1 && a.name, asked ? `Asked to ${asked.action}` : last, x.on && j?.next && `next ${when(j.next)}`].filter(Boolean).join(" · ")))),
    el("div", { class: "ln-b" }, who), el("div", { class: "ln-o" }, often), el("div", { class: "ln-t" }, clock),
    el("div", { class: "ln-a" }, canFlip ? el("button", { class: "ico", type: "button", "aria-label": `${on ? "Pause" : "Resume"} ${x.title}`, title: asked ? `Asked to ${asked.action}` : on ? "Pause" : "Resume", disabled: busy || !!asked, onclick: () => stage(x, "on", !on) }, sign(on ? "pause" : "play")) : el("span")),
    ready_, x.first && x.move && moveLine(x.move));
}

/** A row that opens to show its stages, numbered and joined down the side. */
function stackFold(key, title, sub, bad, open_, rows, extra) {
  const d = el("details", { class: "stack", id: key, open: open.has(key) }, el("summary", {}, el("span", { class: "ln-n" }, face("multi-stage"), el("span", {}, el("strong", {}, el("span", { class: "m" }, "multi-stage: "), title), el("span", { class: "s m" }, dot(bad), sub))), el("span", { class: "bar" }, extra, el("button", { class: "btn", type: "button", onclick: (e) => { e.preventDefault(); open_(); } }, "Open"))),
    el("div", { class: "stack-in" }, rows.map(([no, row]) => el("div", { class: "st" }, el("span", { class: "no" + (no ? "" : " same") }, no), row))));
  d.addEventListener("toggle", () => (d.open ? open.add(key) : open.delete(key))); return d;
}
function stackRow(g, l) {
  const red = l.filter((x) => x.state === "red" || x.move?.status === "blocked").length, run = l.some((x) => x.state === "run");
  return stackFold(g.key, g.title, [`${n(g.list.length, "job")}, ${n(g.most, "stage")}`, red ? `${red} failed` : run ? "running" : ""].filter(Boolean).join(" · "), red ? "red" : run ? "new" : "", () => stackSheet(g), l.map((x) => [x.first ? g.at.get(x.agent.name) : "", line(x)]));
}
/** A multi-stage job you made here. */
function flowRow(f) {
  const last = S.flowRuns.find((r) => r.flow === f.id), [c, word] = last ? CHAIN[last.status] : ["", "Hasn’t run yet"], timed = f.when.days.length > 0 || f.when.monthday > 0;
  return stackFold("flow-" + f.id, plainName(f.name), [f.on ? f.schedule : "Paused", last ? `${word} ${when(last.at)}` : word].join(" · "), c, () => flowSheet(f), f.stages.map((s, k) => [k + 1, el("div", { class: "ln mini-ln" }, el("button", { class: "ln-n", type: "button", onclick: () => flowSheet(f) }, face(s.bot, BOT), el("span", {}, el("strong", {}, s.title), el("span", { class: "s m" }, name(s.bot), s.ask && ", after your OK"))))]),
    timed && el("button", { class: "ico", type: "button", "aria-label": `${f.on ? "Pause" : "Resume"} ${f.name}`, title: f.on ? "Pause" : "Resume", onclick: (e) => { e.preventDefault(); change("flow-turn", { id: f.id, on: !f.on }, f.on ? "Paused" : "On")(e); } }, sign(f.on ? "pause" : "play")));
}

/** Opens Settings at one part. */
const setup = (id) => { open.add(id); go("settings"); $(id)?.scrollIntoView({ behavior: "smooth" }); };
const installed = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
const iphone = /iPhone|iPad/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

/** One thing that is broken: what it is, and sending it to be fixed. */
const fixing = (t) => S.jobRuns.find((r) => r.job === "fix:" + t.key), beingFixed = (t) => fixing(t)?.status === "started";
function breakSheet(t) {
  const run = fixing(t), key = "fix/" + t.key, ok = B("claude")?.tested, note = el("textarea", { rows: "3", "aria-label": "What should Claude do?", placeholder: "What should Claude do? Leave it empty to let Claude work it out." });
  note.value = edits.get(key)?.text ?? ""; note.addEventListener("input", () => edits.set(key, { text: note.value }));
  sheet(t.agent || "Something broke", [beingFixed(t) ? "Claude is working on it" : "Needs a fix", t.at && `since ${when(t.at)}`].filter(Boolean).join(", "), el("p", {}, t.agent ? t.title.replace(`${t.agent}: `, "") : t.title), t.detail && el("p", { class: "m" }, t.detail), run && runRow(run, `Sent ${when(run.at)}`),
    !beingFixed(t) && [ok ? note : el("p", { class: "m s" }, "Set up Claude first, so this app can send it the problem."),
      el("div", { class: "bar" }, ok ? el("button", { class: "btn blue", type: "button", onclick: act(async () => { try { await api("repair", { key: t.key, note: note.value }); edits.delete(key); } finally { await load(); } $("sheet")?.close(); say("Sent to Claude"); }) }, "Send to Claude") : el("button", { class: "btn", type: "button", onclick: () => { $("sheet")?.close(); setup("bot-claude"); } }, "Set up Claude"),
        t.recorded && el("button", { class: "btn", type: "button", onclick: act(async () => { await api("fix", { id: Number(t.key), fix: "Marked fixed by you" }); $("sheet")?.close(); await load(); }, "Closed") }, "Already fixed"))]);
}
const day = (t) => { const d = new Date(t), ago = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 864e5); return ago === 0 ? "Today" : ago === 1 ? "Yesterday" : d.toLocaleDateString([], { weekday: "long", month: "long", day: "numeric", ...(d.getFullYear() !== new Date().getFullYear() && { year: "numeric" }) }); };
/** Prints one report on its own. Phones and computers can both save that as a PDF. */
function paper(r, body) {
  $("paper")?.remove();
  document.body.append(el("div", { id: "paper" }, el("h1", {}, r.title), el("p", { class: "m s" }, [r.agent, name(r.bot), when(r.at)].join(" · ")), el("div", { class: "read" }, md(body))));
  const was = document.title; document.title = r.title;
  addEventListener("afterprint", () => { document.title = was; $("paper")?.remove(); }, { once: true });
  print();
}
const unread = () => { const c = S.reports.filter((r) => !r.seen).length; return `${c ? `${n(c, "report")} to open` : "No new reports"}.`; };
const localDay = (t) => new Date(t).toLocaleDateString("en-CA");
/** What an entry in your preferences says, the proposal first. */
const entryText = (e) => { const first = (p) => /^proposed/i.test(p.title); return [...e.parts].sort((a, b) => first(b) - first(a)).map((p, at) => el("div", at || !first(p) ? {} : { class: "post" }, el("p", { class: "m s" }, p.title), md(p.text))); };
const entryLink = (id) => S.prefsRepo && link(`https://github.com/${S.prefsRepo}/blob/main/logs/${id}.md`, "Open on GitHub");
/** One line of the preference log. Undecided ones are answered in the queue. */
function prefRow(e) {
  return lazy("log-" + e.id, cell(el("h3", {}, dot({ pending: "amber", approved: "green" }[e.status] ?? ""), e.name), el("p", { class: "m s" }, [{ pending: "Not decided", approved: "Permanent" }[e.status] ?? e.status, [e.bot, e.sub].filter(Boolean).join(", "), e.task].filter(Boolean).join(" · ")), e.description && el("p", { class: "s" }, e.description)),
    () => el("div", { class: "in" }, entryText(e), el("div", { class: "bar" }, S.queue.some((i) => i.agent === "preferences" && i.id === e.id) && el("button", { class: "btn pri", type: "button", onclick: () => { review("preferences"); } }, "Decide in the queue"), entryLink(e.id))));
}
/** One file's edit, like a pull request: lines that go, then lines that come. Lines that stay the same at either end are left plain. */
function diff(c) {
  const a = c.before ? c.before.split("\n") : [], b = c.after.split("\n");
  let top = 0, end = 0;
  while (top < a.length && top < b.length && a[top] === b[top]) top++;
  while (end < a.length - top && end < b.length - top && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
  const row = (kind, mark, t) => el("div", { class: "d " + kind }, el("span", { class: "sign", "aria-label": { del: "Removed", ins: "Added" }[kind], "aria-hidden": kind ? null : "true" }, mark), el("span", {}, t || " "));
  return el("div", { class: "diff" }, el("p", { class: "m s file" }, c.file),
    a.slice(0, top).map((t) => row("", "", t)), a.slice(top, a.length - end).map((t) => row("del", "−", t)), b.slice(top, b.length - end).map((t) => row("ins", "+", t)), end ? a.slice(-end).map((t) => row("", "", t)) : null);
}
/** A rule or an agent fix to decide: what it says, who it helps, who raised it, and room for a comment. */
function prefCard(i) {
  const g = i.suggestion, fix = g?.kind === "agent_fix", e = S.prefs.entries.find((x) => x.id === i.id), key = `${i.agent}/${i.id}`, note = el("textarea", { rows: "2", "aria-label": `Comment on ${i.title}`, placeholder: "Add a comment (optional)" });
  note.value = edits.get(key)?.note ?? "";
  const send = (action, done) => i.can && act(async () => {
    const text = note.value.trim();
    if (action === "revise" && !text) { note.focus(); throw Error("Write your comment first."); }
    try { await api("decide", { agent: i.agent, id: i.id, action, text: i.draft, note: text }); edits.delete(key); } finally { await load(); }
    say(done);
  });
  const only = tap("send", "Add comment only", send("revise", "Added to Pending")), lit = () => (only.hidden = !note.value.trim());
  note.addEventListener("input", () => { edits.set(key, { note: note.value }); lit(); }); lit();
  return el("article", { class: "card" }, el("div", { class: "top" }, el("div", {}, el("h3", {}, dot(i.rag), i.title), el("p", { class: "m s" }, [`Sent by ${e ? [e.bot, e.sub].filter(Boolean).join(", ") : name(i.sentBy)}`, day(i.added + "T12:00")].join(" · "))),
    el("div", { class: "acts" }, tap("check", fix ? "Make the change" : "Make permanent", send("approve", "Added to Pending"), "yes"), tap("bin", "Delete", send("skip", "Added to Pending")))),
    i.answer && el("p", { class: "note" }, `${{ ok: "Changed", waiting: "Needs you", failed: "Didn’t work" }[i.answer.status]}: ${i.answer.result}`),
    e?.description && el("p", {}, e.description), el("div", { class: "post" }, el("p", { class: "m s" }, fix ? `Proposed change · ${n(g.changes.length, "edit")} in ${n(new Set(g.changes.map((c) => c.file)).size, "file")}` : "Proposed preference"), md(i.draft)),
    fix && g.changes.map(diff),
    g && el("dl", { class: "facts s" }, [[fix ? "Agent" : "Helps", g.applies_to.join(", ")], g.said && ["You said", `“${g.said}”`], ["Why", g.why]].filter(Boolean).map(([k, v]) => [el("dt", { class: "m" }, k), el("dd", {}, v)])),
    el("div", { class: "edit" }, note, el("div", { class: "foot end" }, only)),
    e && lazy("why-" + i.id, el("h3", { class: "m s" }, "Why this came up"), () => el("div", { class: "in" }, entryText({ ...e, parts: e.parts.filter((p) => !/^proposed/i.test(p.title)) }), el("div", { class: "bar" }, entryLink(e.id)))));
}
/** One report. Its text is fetched the first time it is opened. */
function reportRow(r) {
  const mark = dot(r.seen ? "" : "new"), sub = el("p", { class: "m s" }, [!r.seen && "New", r.agent, name(r.bot), new Date(r.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })].filter(Boolean).join(" · "));
  return lazy("report-" + r.id, cell(el("h3", {}, mark, r.title), sub), () => {
    const box = el("div", { class: "in" }, el("p", { class: "m s" }, "Loading…"));
    const show = (body) => box.replaceChildren(el("div", { class: "read" }, md(body)), el("div", { class: "bar" }, el("button", { class: "btn", type: "button", onclick: () => paper(r, body) }, "Print or save PDF"), copy(body, "Copy"), el("button", { class: "btn", type: "button", onclick: act(async () => { if (!confirm(`Delete “${r.title}”? It can’t be brought back.`)) return; await api("report-remove", { id: r.id }); await load(); say("Deleted"); }) }, "Delete")), taskPart(r));
    const get = async () => {
      try { const { body } = await api("report?id=" + encodeURIComponent(r.id)); bodies.set(r.id + r.at, body); r.seen = 1; mark.className = "dot "; $("unread")?.replaceChildren(unread()); sub.textContent = sub.textContent.replace(/^New · /, ""); show(body); }
      catch (e) { if (!e.gate) box.replaceChildren(el("p", { class: "err" }, e.message), el("button", { class: "btn", type: "button", onclick: get }, "Try again")); }
    };
    if (bodies.has(r.id + r.at)) show(bodies.get(r.id + r.at)); else get();
    return box;
  });
}
/** Turns something in a report into a queue item. This app never edits the queue repo, so Duet adds it. */
function taskPart(r) {
  const start = `Add one task to my queue, from the report “${r.title}” (${r.agent}, ${r.id}).`, sent = S.asks.filter((a) => a.note.startsWith(start)), key = "task/" + r.id, on = S.hub.tested;
  const ask = (t) => `${start} In ${S.queueRepo || S.repo}, follow its AGENTS.md, add it for the agent it fits best, and commit to main. Do this yourself, and only add the task; don't start it. The task: ${t}`;
  const note = el("textarea", { rows: "2", "aria-label": "What needs doing?", placeholder: "What needs doing?" }); note.value = edits.get(key)?.text ?? ""; note.addEventListener("input", () => edits.set(key, { text: note.value }));
  const text = () => { const t = note.value.trim(); if (!t) throw Error("Write what needs doing."); return ask(t); };
  return fold("task-" + r.id, el("h3", { class: "m" }, "Make a task from this"), el("div", { class: "in" }, note, el("div", { class: "bar" }, on ? el("button", { class: "btn pri", type: "button", onclick: act(async () => { await api("instruct", { text: text() }); edits.delete(key); await load(); }, "Sent to Duet") }, "Add to queue") : el("button", { class: "btn", type: "button", onclick: act(() => navigator.clipboard.writeText(text()), "Copied") }, "Copy request")),
    el("p", { class: "m s" }, on ? "Duet adds it to your queue." : "Duet isn’t set up to listen yet, so paste the request to any bot that can edit your queue repo."),
    sent.map((a) => el("p", { class: "s" }, dot({ ok: "green", failed: "red" }[a.status] ?? "amber"), a.note.split("The task: ")[1] ?? "", el("span", { class: "m" }, ` ${{ queued: WAIT(), started: "Duet is adding it now", ok: "Added", failed: "Didn’t work", waiting: "Duet needs you" }[a.status]}${a.result ? `: ${a.result}` : ""}`)))));
}
// The workflow map
const KIND = { start: "clock", from: "link", read: "inn", file: "doc", agent: "bot", ask: "hand", write: "outt", to: "link" }, TITLE = { start: "Starts", from: "Carries on from", read: "Reads", file: "Reads", agent: "Agent", ask: "You approve", write: "Result", to: "Hands on to" };
const SORT = { "Rules and gates": "Rule", "How-to": "How-to", Scripts: "Script", "Live state": "Live state" };
/** Each document an agent opens, in the order it matters: its instructions, rules, how-tos, scripts, then live state. */
function filesOf(a) {
  const short = (p) => p.split("/").slice(/^(readme|instructions)\./i.test(p.split("/").pop()) ? -2 : -1).join("/"), size = (w) => (w ? ` · ${n(w, "word")}` : ""), rank = (c) => (Object.keys(SORT).indexOf(c) + 1 || 9);
  return [...(a.home ? [{ name: "instructions.md", path: a.home, use: `Start here${size(a.words)}` }] : []),
    ...a.reads.filter((r) => r.name !== a.home && !["Apps and web", "Other repos"].includes(r.category)).sort((x, y) => rank(x.category) - rank(y.category)).map((r) => ({ name: short(r.name), path: r.name, use: `${SORT[r.category] ?? r.category}${size(r.words)}` })),
    ...a.missing.map((m) => ({ name: short(m), path: m, use: "Named but not found", lost: true }))];
}
/** Apps and repos: the ones its Connections table explains, then any others its files name. */
function sourcesOf(a, f) {
  const had = new Set(f.reads.map((r) => r.name)), more = a.reads.filter((r) => ["Apps and web", "Other repos"].includes(r.category)).map((r) => ({ name: r.category === "Other repos" ? r.name.split("/").pop() : r.name, use: r.category === "Other repos" ? "Repo" : "App" })).filter((r) => !had.has(r.name) && had.add(r.name));
  return [...(a.picks ? [{ name: "Bot queue", use: "Work other bots left for it" }] : []), ...f.reads, ...more];
}
/** Everything the map draws: your agents, plus the steps you added. */
function flowJobs() {
  const agents = S.agents.map((a) => {
    const f = a.flow ?? { after: [], reads: [], writes: [], asks: false }, titles = [...a.runs.matchAll(/"([^"]+)"/g)].map((m) => m[1].toLowerCase()), j = S.jobs.find((x) => x.name === a.name), last = j && S.jobRuns.find((r) => r.job === j.id);
    const r = [...S.routines, ...S.noted].find((x) => x.bot === a.bot && (x.channel === a.name || x.name === a.name || titles.includes(x.name.toLowerCase()))), bad = r?.lastStatus && !["succeeded", "ok", "running"].includes(r.lastStatus);
    const off = j ? !j.on : r && !r.enabled, tone = off ? "" : j ? (last ? RUN[last.status][0] : "") : bad ? "red" : r?.lastRun ? "green" : "";
    const when = j ? j.schedule : a.runs.replace(/^\s*(routine\s+)?"[^"]+",?\s*/i, "") || r?.schedule || "";
    return { name: a.name, bot: a.bot, botName: name(a.bot), after: f.after, reads: sourcesOf(a, f), files: filesOf(a), writes: f.writes, asks: f.asks, queue: waiting().filter((i) => i.agent === a.name).length, start: /^on demand/i.test(when) || !when ? { title: "When you ask", sub: "" } : { title: off ? "Paused" : "On a schedule", sub: when }, tone, ran: last?.at ?? r?.lastRun ?? "", agent: a, sched: r || j };
  });
  return agents;
}
/** The words in one box. */
function label({ kind, job: j, title, sub }) {
  if (kind === "start") { const brief = j.start.sub.replace(/\s*\(?\b(America\/)?(Toronto|New[ _]York|EST|EDT|ET)\b\)?/g, "").replace(/\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun)(?:|s|nes|rs|ur)day( to |, | and |-)/g, "$1$2").replace(/( to | and |, |-)(Mon|Tue|Wed|Thu|Fri|Sat|Sun)(?:|s|nes|rs|ur)day\b/g, "$1$2").replace(/([A-Z][a-z]{2}) to (?=[A-Z][a-z]{2}\b)/g, "$1-").trim().replace(/^[a-z]/, (c) => c.toUpperCase()); return j.start.title === "On a schedule" ? [brief.replace(/ ?(\d{1,2}:\d\d [AP]M).*/, ""), brief.match(/\d{1,2}:\d\d [AP]M.*/)?.[0] ?? ""] : [j.start.title, brief]; }
  if (kind === "ask") return ["You approve", j.queue ? `${j.queue} waiting` : "Before it goes out"];
  if (kind === "agent") return [j.name.replaceAll("_", "_\u200b"), j.files.length ? `Reads ${n(j.files.length, "document")}` : "Works from its prompt"];
  return [title.replaceAll("_", "_\u200b"), kind === "from" ? "Its result" : kind === "to" ? "Carries on" : sub];
}
/** One picture: a job, or several that carry on from each other. */
function map(jobs, all = jobs, open_ = about) {
  const narrow = innerWidth <= 720, p = place(jobs, { ...(narrow && { w: 172, x: 30 }), all }), svg = (t, a) => { const e = document.createElementNS("http://www.w3.org/2000/svg", t); for (const [k, v] of Object.entries(a)) e.setAttribute(k, v); return e; };
  const lines = svg("svg", { width: p.width, height: p.height, "aria-hidden": "true" });
  for (const l of p.lines) lines.append(svg("path", { d: l.d, class: l.kind }));
  const tree = el("div", { class: "tree", style: `width:${p.width}px;height:${p.height}px` }, lines, p.nodes.map((x) => {
    const j = x.job, [t, sub] = label(x), tone = x.lost ? "amber" : x.kind === "agent" ? j.tone : x.kind === "ask" && j.queue ? "amber" : "";
    return el("button", { type: "button", class: `node k-${x.kind}`, title: [t, sub].filter(Boolean).join("\n"), "aria-label": `${j.name}, ${TITLE[x.kind]}: ${t} ${sub}`, style: `left:${x.x}px;top:${x.y}px;width:${p.w}px;height:${p.h}px`, onclick: () => open_(x.kind, j, x.path ?? x.title) }, icon(KIND[x.kind]), el("span", {}, el("b", {}, t), sub && el("span", {}, sub)), tone && dot(tone));
  }));
  const flow = el("div", { class: "flow", tabindex: "0", role: "group", "aria-label": `${jobs.map((j) => j.name).join(", ")}: workflow map` }, tree);
  // With a mouse, drag the background to move around.
  flow.addEventListener("pointerdown", (e) => { if (e.pointerType !== "mouse" || e.button || e.target.closest(".node")) return; const x = e.clientX, at = flow.scrollLeft, move = (m) => { flow.scrollLeft = at - (m.clientX - x); }; flow.classList.add("held"); addEventListener("pointermove", move); addEventListener("pointerup", () => { flow.classList.remove("held"); removeEventListener("pointermove", move); }, { once: true }); });
  // Fitting keeps the whole shape in view. Boxes still open in full.
  flow.size = (z) => { flow.at = Math.max(.25, Math.min(1.6, z)); tree.style.zoom = String(flow.at); };
  flow.fit = (w, h = Infinity) => flow.size(Math.min(1.1, w / p.width, h / p.height));
  return flow;
}
const KEY = [["start", "Start"], ["read", "Reads from"], ["file", "Document"], ["agent", "Agent"], ["ask", "You approve"], ["write", "Output"]];
const legend = () => el("p", { class: "key m s" }, KEY.map(([k, t_]) => el("span", {}, el("i", { class: "sq k-" + k }), t_)));
/** A way back to what was open before, at the top of the sheet that replaced it. */
const backTo = (label_, go_) => $("sheet")?.querySelector(".top").after(el("button", { class: "more s back", type: "button", onclick: go_ }, `‹ ${label_}`));
/** One agent's workflow, sized to the space it has, with a button for the whole screen. */
function flowPart(a, back) {
  const jobs = flowJobs(), j = jobs.find((x) => x.name === a.name); if (!j) return null;
  const m = map([j], jobs, (...x) => { about(...x); backTo(a.name, back); });
  new ResizeObserver(() => { const w = m.clientWidth - 40, h = Math.min(innerHeight * .56, 560) - 40; if (w > 0) { m.fit(w, h); const need = m.at; m.fit(w); if (m.at > .62) m.size(Math.max(.62, need)); } }).observe(m);
  return el("section", { class: "flowbox" }, el("div", { class: "top" }, el("h3", {}, "How it works"), el("button", { class: "btn", type: "button", onclick: () => bigMap(a.name) }, "Full screen")), m, legend());
}
/** Several jobs in one picture, sized to the space it has. */
function bigPart(jobs, one) {
  const m = map(jobs, jobs, (...x) => about(...x));
  new ResizeObserver(() => { const w = m.clientWidth - 40; if (w > 0) { m.fit(w); if (m.at < .45) m.size(.45); } }).observe(m);
  return el("section", { class: "flowbox" }, el("div", { class: "top" }, el("h3", {}, "How it works"), el("button", { class: "btn", type: "button", onclick: () => bigMap(one) }, "Full screen")), m, legend());
}
/** The same map on the whole screen, with every agent it is joined to. */
function bigMap(one) {
  const jobs = flowJobs(), group = trees(jobs).find((g) => g.some((j) => j.name === one)), m = map(group, jobs), fit = () => m.fit(m.clientWidth - 48, m.clientHeight - 48);
  const d = el("dialog", { id: "whole", "aria-label": `${one}, workflow`, onclose: () => d.remove() }, el("div", { class: "whole" }, el("div", { class: "top" }, el("div", {}, el("h2", {}, one), el("p", { class: "m s" }, group.length > 1 ? `With ${group.filter((j) => j.name !== one).map((j) => j.name).join(", ")}` : "Press a box to see what is behind it")),
    el("div", { class: "bar" }, el("button", { class: "btn", type: "button", "aria-label": "Smaller", onclick: () => m.size(m.at - .15) }, "−"), el("button", { class: "btn", type: "button", "aria-label": "Bigger", onclick: () => m.size(m.at + .15) }, "+"), el("button", { class: "btn", type: "button", onclick: fit }, "Fit"), tap("x", "Close", () => d.close()))), m, el("div", { class: "foot2" }, legend())));
  document.body.append(d); d.showModal(); fit();
}
/** A sheet over the page. It closes with its button, Escape or a tap outside. */
function listSheet(title, sub, body, wide = true) {
  const box = el("div", { class: "fill" }), d = sheet(title, sub, box); const draw = (mine) => { if (d.still && mine !== true) return; paint(); }, paint = () => box.replaceChildren(...[body()].flat(3).filter(Boolean));
  if (wide) d.classList.add("roomy");
  paint(); d.redraw = draw; return d;
}
function sheet(title, sub, ...body) {
  $("sheet")?.remove();
  const [name_, lead] = [title].flat();
  const d = el("dialog", { id: "sheet", "aria-label": name_, onclose: () => d.remove(), onclick: (e) => e.target === d && d.close() }, el("div", {}, el("div", { class: "top" + (lead ? " led" : "") }, lead, el("div", {}, el("h2", {}, name_), sub && el("p", { class: "m s" }, sub)), tap("x", "Close", () => d.close())), body));
  document.body.append(d); d.showModal(); return d;
}
const leave = (to) => { $("sheet")?.close(); $("whole")?.close(); go(to); scrollTo(0, 0); };
/** What is behind one box on the map. */
function about(kind, j, one = "") {
  if (kind === "from" || kind === "to") { const o = one && flowJobs().find((k) => k.name === one); if (o) return about("agent", o); kind = kind === "from" ? "read" : "write"; }
  const jobs = flowJobs(), a = j.agent;
  const others = (k, what) => jobs.filter((o) => o.name !== j.name && o[k].some((r) => r.name === what)).map((o) => o.name), also = (words, l) => l.length > 0 && el("p", { class: "m s" }, `${words} ${l.join(", ")}`);
  const list = (rows) => el("ul", { class: "things" }, rows.map((r) => el("li", {}, r)));
  const jump = (x) => { const o = jobs.find((k) => k.name === x); return o ? el("button", { class: "jump", type: "button", onclick: () => about("agent", o) }, x) : x; };
  if (kind === "start") return sheet(j.start.title, j.name, el("p", {}, j.start.sub || "It has no schedule. It runs when you ask its bot."), j.ran && el("p", { class: "m s" }, `Last ran ${when(j.ran)}`), el("div", { class: "bar" }, el("button", { class: "btn pri", type: "button", onclick: () => leave("schedules") }, "Open schedules")));
  if (kind === "ask") return sheet("You approve", j.name, el("p", {}, j.queue ? `${n(j.queue, "item")} waiting for your answer.` : "Nothing is waiting right now."), j.writes.some((w) => w.asks) && el("p", {}, el("span", { class: "m" }, "Only after your yes: "), j.writes.filter((w) => w.asks).map((w) => w.name).join(", ")), el("div", { class: "bar" }, el("button", { class: "btn pri", type: "button", onclick: () => (waiting().some((i) => i.agent === j.name) ? review(j.name) : leave("overview")) }, "Open the queue")));
  if (kind === "file") { const f = j.files.find((x) => x.path === one), rest = jobs.filter((o) => o.name !== j.name && o.files.some((x) => x.path === f.path)).map((o) => o.name); return sheet(f.name, `Read by ${j.name}`, el("p", {}, f.use), el("p", { class: "m s" }, f.path), also("Also read by", rest), !f.lost && S.repo && el("div", { class: "bar" }, link(`https://github.com/${S.repo}/blob/main/${f.path}`, "Open on GitHub"))); }
  if (kind === "read") return sheet("Reads", j.name, list([...(one ? [] : j.after).map((x) => [el("h3", {}, jump(x)), el("p", { class: "s" }, "The result of this job")]), ...j.reads.filter((r) => !one || r.name === one).map((r) => [el("h3", {}, r.name), r.use && el("p", { class: "s" }, r.use), also("Also read by", others("reads", r.name)), also("Written by", others("writes", r.name))])]));
  if (kind === "write") { const on = one ? [] : jobs.filter((o) => o.after.includes(j.name)); return sheet("Results", j.name, list([...j.writes.filter((w) => !one || w.name === one).map((w) => [el("h3", {}, w.name), w.asks && el("p", { class: "note" }, "Only after your approval"), w.use && el("p", { class: "s" }, w.use), also("Also written by", others("writes", w.name))]), ...on.map((o) => [el("h3", {}, jump(o.name)), el("p", { class: "s" }, "Carries on from this job")])]), el("div", { class: "bar" }, j.writes.some((w) => w.name === "Reports tab" && (!one || one === w.name)) && el("button", { class: "btn pri", type: "button", onclick: () => { Object.assign(rf, { agent: "", bot: "" }); leave("reports"); } }, "Open reports"))); }
  const by = {}; for (const r of a.reads) (by[r.category] ??= []).push(r);
  sheet(a.name, [j.botName, j.start.sub || j.start.title].join(" · "), el("p", {}, a.description), j.ran && el("p", { class: "m s" }, `Last ran ${when(j.ran)}`), el("p", { class: "m s" }, `Main instructions: ${n(a.words, "word")}, read on every run.`),
    Object.entries(by).map(([c, rs]) => el("div", { class: "cat" }, el("span", { class: "m" }, c), el("ul", {}, rs.map((r) => el("li", {}, r.name.replace(`agents/${a.name}/`, ""), r.words ? el("span", { class: "m s" }, `  ${n(r.words, "word")}`) : null))))),
    a.missing.length ? el("p", { class: "err" }, `Named but not found: ${a.missing.join(", ")}`) : null, el("div", { class: "bar" }, a.home && link(`https://github.com/${S.repo}/blob/main/${a.home}`, "Edit on GitHub")));
}
/** One part of the queue. Its colour and icon say who it waits for. */
const lane = (id, kind, ic, title, count, ...kids) => el("section", { id, class: `box lane k-${kind}` }, el("header", {}, icon(ic), el("div", {}, el("h2", {}, title)), el("b", { class: "count" }, count.toLocaleString())), kids);
const senders = (l) => [...new Set(l.map((i) => name(i.sentBy || i.bot)))].join(" and ");
/** Everything one agent is waiting on you for, ready to answer. Your answers collect at the bottom until you send them. */
function review(a, first = "", back = "") {
  const mine = () => waiting().filter((i) => i.agent === a), l0 = mine()[0], from = mine().length ? senders(mine()) : name(agent(a)?.bot);
  listSheet(a, [`Sent by ${from}`, l0?.words.means].filter(Boolean).join(". "), () => {
    const l = mine().sort((x, y) => (y.id === first) - (x.id === first) || (x.rag !== "red") - (y.rag !== "red")), held = S.pending.filter((d) => d.status === "held" && d.agent === a), to = [...new Set(held.map((d) => name(d.bot)))].join(" and "), warn = [...new Set(held.map((d) => d.warn).filter(Boolean))].join(" ");
    return [back && el("button", { class: "more s back", type: "button", onclick: () => botSheet(back, "jobs") }, `‹ ${name(back)}`), l.length > 0 && !l[0].can && el("p", { class: "note" }, `To answer these from here, set up ${name(l[0].bot)} in Settings.`),
      l.length ? el("div", { class: "box flat" }, l.map(a === "preferences" || a === "agent-fixes" ? prefCard : card)) : el("p", { class: "m" }, held.length ? "All answered. Send them when you’re ready." : "Nothing is waiting for you here."),
      held.length > 0 && el("div", { class: "sendbar" }, el("span", {}, el("strong", {}, `${n(held.length, "answer")} ready`), el("span", { class: "s m" }, warn || "Nothing goes out until you send")), el("button", { class: "btn blue", type: "button", onclick: act(async () => { try { const { sent } = await api("send-held", { agent: a }); say(`${n(sent, "answer")} sent`); } finally { await load(); } }) }, `Send to ${to}`))];
  });
}
/** Everything a bot has sent you to decide. */
function forYou() {
  const box = el("div"), draw = () => {
    const hit = waiting().filter((i) => (!q.rag || i.rag === q.rag) && (!q.agent || i.agent === q.agent) && (!q.from || i.sentBy === q.from)), by = new Map();
    for (const i of hit) by.set(i.agent, [...(by.get(i.agent) ?? []), i]);
    box.replaceChildren(...[...by].map(([a, l]) => {
      const red = l.filter((i) => i.rag === "red").length, from = new Set(l.map((i) => i.sentBy).filter(Boolean)), off = l.some((i) => !i.can);
      return lazy("q-" + a, cell(el("h3", {}, dot(red ? "red" : l.some((i) => i.rag === "amber") ? "amber" : "green"), a), el("p", { class: "m s" }, [n(l.length, "item"), red && `${red} urgent`, from.size === 1 && `sent by ${name([...from][0])}`].filter(Boolean).join(", "))),
        () => el("div", {}, off ? el("p", { class: "tip m s" }, `To answer these from here, set up ${name(l.find((i) => !i.can).bot)} in Settings.`) : l[0].words.means && el("p", { class: "tip m s" }, l[0].words.means), l.map(a === "preferences" || a === "agent-fixes" ? prefCard : card)));
    }), ...(hit.length ? [] : [cell(el("p", { class: "m" }, waiting().length ? "Nothing matches these filters." : "Nothing is waiting for you."))]));
  };
  const pick = (k, label, opts) => el("select", { "aria-label": label, onchange: (e) => { q[k] = e.target.value; if (k === "agent" && q.agent) open.add("q-" + q.agent); draw(); } }, el("option", { value: "" }, label), opts.map(([v, t]) => el("option", { value: v, selected: q[k] === v }, t)));
  const all = (k) => [...new Set(S.queue.map((i) => i[k]).filter(Boolean))].sort();
  draw();
  return lane("for-you", "ask", "hand", "Human Approval", waiting().length, el("div", { class: "bar picks" },
    pick("agent", "All agents", all("agent").map((a) => [a, a])), pick("from", "All bots", all("sentBy").map((b) => [b, name(b)])), pick("rag", "All status", [["red", "Red"], ["amber", "Amber"], ["green", "Green"]])), box);
}
const agent = (a) => S.agents.find((x) => x.name === a);
/** "luma-events (Grok Bot) → email-outreach (Duet)" */
const route = (from, sent, to, by) => { const who = (a, b) => [a, b && el("span", { class: "m" }, ` ${name(b)}`)]; return el("p", { class: "s route" }, el("span", {}, who(from, sent)), icon("link"), el("span", {}, who(to, by || agent(to)?.bot))); };
/** Work bots leave for each other. Nothing here waits for you. */
function botToBot() {
  const row = (t) => {
    const days = Math.floor((Date.now() - Date.parse(t.started || t.added)) / 864e5), a = agent(t.to), slow = t.started ? days >= 1 : days >= 3;
    return fold(`t-${t.to}/${t.id}`, cell(el("h3", {}, dot(slow ? "amber" : t.started ? "green" : ""), t.title), route(t.from, t.sentBy, t.to, t.startedBy), el("p", { class: "m s" }, t.started ? `Being worked on since ${when(t.started)}` : `Waiting to be picked up · added ${day(t.added + "T12:00").replace(/^(Today|Yesterday)$/, (d) => d.toLowerCase())}${t.expires ? ` · ${expiry(t.expires).toLowerCase().replace(/ ([a-z]{3}) (\d)/, (_, m, d) => ` ${m[0].toUpperCase()}${m.slice(1)} ${d}`)}` : ""}`)),
      el("div", { class: "in" }, el("p", {}, t.action), t.notes && md(t.notes), !t.started && a && !a.picks && el("p", { class: "note" }, `${t.to} isn’t set up to pick up work from other bots yet. Its instructions need a “Bot queue” section.`), el("div", { class: "bar" }, web(t.link) && link(t.link, "Open link"),
        t.here && t.started && el("button", { class: "btn", type: "button", onclick: act(async () => { if (!confirm(`Let another run start “${t.title}”? ${name(t.startedBy)} may already have done part of it, so check first.`)) return; await api("task-back", { agent: t.to, id: t.id }); await load(); say("Put back"); }) }, "Put back"),
        t.here && el("button", { class: "btn", type: "button", onclick: act(async () => { if (!confirm(`Cancel “${t.title}”? No bot will do it.`)) return; await api("task-cancel", { agent: t.to, id: t.id }); await load(); say("Cancelled"); }) }, "Cancel"))));
  };
  const list = [...S.tasks].sort((a, b) => !!b.started - !!a.started);
  return lane("bot-to-bot", "agent", "bot", "Bot To Bot", list.length, list.length ? list.map(row) : cell(el("p", { class: "m" }, "No bot has left work for another.")));
}
/** Your answers. They are held here until you send them, so each bot starts once for all of them. */
function pending() {
  const held = S.pending.filter((d) => d.status === "held"), sent = S.pending.filter((d) => d.status !== "held"), bots = [...new Set(held.map((d) => d.bot))].sort(), of = (b) => held.filter((d) => !b || d.bot === b);
  const go = (b = "") => act(async () => {
    const by = new Map(), warn = new Set();
    for (const d of of(b)) { const k = `${d.said}, ${d.agent}`; by.set(k, (by.get(k) ?? 0) + 1); if (d.warn) warn.add(`${d.agent}: ${d.warn}`); }
    if (!confirm([`Send ${n(of(b).length, "answer")} to ${b ? name(b) : bots.map(name).join(" and ")}?`, [...by].map(([k, c]) => `${c} × ${k}`).join("\n"), [...warn].join("\n")].filter(Boolean).join("\n\n"))) return;
    try { const { sent } = await api("send-held", { bot: b }); say(`${n(sent, "answer")} sent`); } finally { await load(); }
  });
  // An answer you take back keeps what you had typed.
  const undo = (d) => el("button", { class: "btn", onclick: act(async () => { await api("undecide", { id: d.id }); if (d.text || d.note) edits.set(`${d.agent}/${d.item}`, { ...(d.text && { text: d.text }), ...(d.subject && { subject: d.subject }), ...(d.note && { note: d.note }) }); await load(); }, "Back in the queue") }, "Undo");
  const back = (d) => el("button", { class: "btn", onclick: act(async () => { if (!confirm(`${name(d.bot)} picked this up but never reported back. It may already have done it, so check first. Put it back in the queue?`)) return; await api("undecide", { id: d.id }); await load(); }) }, "Put back");
  const row = (d) => el("div", { class: "cell sent" }, el("div", {}, el("h3", {}, dot(d.status === "held" ? "new" : "amber"), d.title), el("p", { class: "m s" }, [d.said, d.agent, d.status === "started" ? `${name(d.bot)} picked it up` : d.status === "queued" && `waiting for ${name(d.bot)}`, when(d.at)].filter(Boolean).join(" · ")), d.note && el("p", { class: "s" }, `“${d.note}”`)),
    d.status !== "started" ? undo(d) : Date.now() - Date.parse(d.at) > 108e5 && back(d));
  return lane("pending", "start", "clock", "Pending", S.pending.length,
    held.length > 0 && el("div", { class: "cell all" }, el("button", { class: "btn pri", type: "button", onclick: go() }, `Send all ${held.length.toLocaleString()}`), bots.length > 1 && bots.map((b) => el("button", { class: "btn", type: "button", onclick: go(b) }, `Only ${name(b)}, ${of(b).length}`))),
    held.length > 0 && lazy("held", cell(el("h3", {}, "Ready to send"), el("p", { class: "m s" }, n(held.length, "answer"))), () => el("div", {}, held.map(row))),
    sent.length > 0 && lazy("sent", cell(el("h3", {}, "Sent"), el("p", { class: "m s" }, `${n(sent.length, "answer")} with ${[...new Set(sent.map((d) => name(d.bot)))].join(" and ")}`)), () => el("div", {}, sent.map(row))),
    !S.pending.length && cell(el("p", { class: "m" }, "Your answers collect here until you send them.")));
}
/** Both logs together: what you decided, and what bots did for each other. */
function finished() {
  const TONE = { approved: "green", done: "green", "done by hand": "green", rejected: "", cancelled: "", withdrawn: "", "not actioned": "", "couldn't do": "red" };
  const row = (r) => cell(el("h3", {}, dot(TONE[r.outcome] ?? "amber"), S.queueRepo && r.file ? out(`https://github.com/${S.queueRepo}/blob/main/${r.file}`, r.title) : r.title),
    r.to ? route(r.from, r.sentBy, r.to, r.by) : el("p", { class: "s" }, r.from, r.sentBy && el("span", { class: "m" }, ` ${name(r.sentBy)}`)), r.result && el("p", { class: "s" }, r.result), el("p", { class: "m s" }, `${r.outcome[0]?.toUpperCase() ?? ""}${r.outcome.slice(1)} · ${day(r.day + "T12:00")}`));
  const log = (id, title, l) => lazy(id, cell(el("h3", {}, title), el("p", { class: "m s" }, l.length ? n(l.length, "item") : "Nothing yet")), () => el("div", {}, l.map(row)));
  return lane("finished", "write", "check", "Finished", S.decided.length + S.done.length, log("log-you", "Human Approval", S.decided), log("log-bots", "Bot To Bot", S.done));
}
/** What the pipeline shows. The cards at the top pick a bot or an agent. */
const pf = { bot: "", agent: "", done: false };
try { pf.done = localStorage.getItem("show-finished") === "1"; } catch { /* only a convenience */ }
/**
 * Every piece of work once, in one of four places. It moves when the work does: you answer, it waits in Pending, a bot
 * works on it, and it is finished or comes back to you.
 */
function pieces() {
  const out = [], put = (at, x) => out.push({ col: at, ...x }), old = Date.now() - 7 * 864e5, next = (a) => S.agents.filter((x) => x.flow?.after?.includes(a)).map((x) => x.name);
  for (const i of waiting()) put("you", { title: i.title, agent: i.agent, bot: i.bot || i.sentBy, item: i, tone: i.blocked || i.answer?.status === "failed" ? "red" : i.rag, at: i.added, note: i.answer ? i.answer.result : i.blocked || [i.check, i.expires && expiry(i.expires)].filter(Boolean).join(" · "), then: next(i.agent) });
  for (const d of S.pending) put("pending", { title: d.title, agent: d.agent, bot: d.bot, answer: d, tone: d.status === "held" ? "new" : d.status === "started" ? "green" : "amber", at: d.at, note: d.status === "held" ? `${d.said}, not sent yet` : d.status === "started" ? `${name(d.bot)} is doing it` : `Waiting for ${name(d.bot)}` });
  for (const t of S.tasks) {
    const to = agent(t.to), hours = (Date.now() - Date.parse(t.started || t.added)) / 36e5, stuck = t.started ? hours > 6 : to && !to.picks;
    put("bots", { title: t.title, agent: t.to, bot: t.startedBy || to?.bot || "", from: t.from, task: t, tone: stuck ? "red" : t.started ? "green" : hours > 72 ? "amber" : "", at: t.started || t.added, note: t.started ? (stuck ? "Started, and nothing heard since" : `${name(t.startedBy)} is doing it`) : stuck ? `${t.to} can’t pick up work from other bots yet` : hours > 72 ? "Nobody has picked it up in 3 days" : "Waiting to be picked up" });
  }
  for (const m of S.moves.filter((x) => x.status !== "done")) put(m.status === "notes" ? "you" : "bots", { title: `Move ${m.agent} to ${name(m.to)}`, agent: m.agent, bot: m.status === "checking" ? m.to : m.from, move: m, tone: ["blocked", "notes"].includes(m.status) ? "red" : "amber", at: m.at, note: m.note || { checking: `${name(m.to)} is getting ready`, notes: "Approve its instructions", stopping: `Waiting for ${name(m.from)} to stop` }[m.status] });
  for (const r of S.flowRuns) {
    const s = r.stages[r.step] ?? r.stages.at(-1), over = ["done", "stopped"].includes(r.status);
    if (!over || Date.parse(r.moved) > old) put(over ? "done" : r.status === "running" ? "bots" : "you", { title: r.name, agent: plainName(r.name), icon: "multi-stage", bot: s.bot, flow: r, tone: { stuck: "red", asking: "amber", running: "green", done: "green" }[r.status] ?? "", at: r.moved, closed: over && { result: r.note },
      note: over ? `${CHAIN[r.status][1]}, ${day(r.moved)}` : `Stage ${r.step + 1} of ${r.stages.length}: ${r.status === "running" ? `${name(s.bot)} is on it` : r.status === "asking" ? "waits for your OK" : r.note}` });
  }
  for (const r of S.jobRuns.filter((x) => x.job && !/^(ask|fix|flow):/.test(x.job))) {
    const a = S.jobs.find((j) => j.id === r.job), live = ["started", "queued"].includes(r.status), once = a?.origin === "once", x = { title: r.name, agent: once ? "One-off task" : r.job.startsWith("plan:") ? "multi-stage" : (a && agentOf(a)?.name) || r.name, bot: r.bot || "claude", run: r, job: once && a, at: r.at };
    if (live) put("bots", { ...x, tone: r.status === "started" ? "green" : "", note: r.status === "started" ? "Running now" : `Waiting for ${name(r.bot)}` });
    else if (once && Date.parse(r.at) > old) put("done", { ...x, tone: RUN[r.status]?.[0] ?? "", closed: { result: r.summary }, note: `${RUN[r.status]?.[1] ?? r.status}, ${day(r.at)}` });
  }
  for (const r of [...S.decided, ...S.done]) if (Date.parse(r.day + "T12:00") > old) put("done", { title: r.title, agent: r.to || r.from, bot: r.by || r.sentBy, from: r.to ? r.from : "", closed: r, tone: ["approved", "done", "done by hand"].includes(r.outcome) ? "green" : r.outcome === "couldn't do" ? "red" : "", at: r.day + "T12:00", note: [r.outcome && r.outcome[0].toUpperCase() + r.outcome.slice(1), day(r.day + "T12:00")].filter(Boolean).join(", ") });
  return out;
}
/** What is behind one piece: where it came from, where it is and where it goes next. */
function pieceSheet(x) {
  if (x.flow) return chainSheet(x.flow);
  if (x.item?.suggestion?.flow) return planSheet(x.item);
  if (x.item) return review(x.agent, x.item.id);
  const t = x.task, d = x.answer, path = [x.from && [x.from, agent(x.from)?.bot], [x.agent, x.bot], ...S.agents.filter((a) => a.flow?.after?.includes(x.agent)).map((a) => [a.name, a.bot])].filter(Boolean);
  const then = (label, sure, url, body, done) => el("button", { class: "btn", type: "button", onclick: act(async () => { if (sure && !confirm(sure)) return; await api(url, body); $("sheet")?.close(); await load(); say(done); }) }, label);
  sheet(x.title, x.note, path.length > 1 && el("div", { class: "route" }, path.map(([a, b], k) => [k > 0 && icon("link"), el("span", { class: a === x.agent ? "at" : "" }, a, b && el("span", { class: "m" }, ` ${name(b)}`))])),
    x.job && el("p", { class: "pre" }, x.job.instructions), x.job && chips(x.job.files ?? []), t?.action && el("p", {}, t.action), t?.notes && md(t.notes), d?.text && el("pre", {}, d.text), d?.note && el("p", {}, `“${d.note}”`), x.closed?.result && el("p", {}, x.closed.result), x.move && moveLine(x.move),
    el("p", { class: "m s" }, `${x.col === "done" ? "Finished" : "Since"} ${day(x.at.length === 10 ? x.at + "T12:00" : x.at)}`),
    el("div", { class: "bar" }, web(t?.link) && link(t.link, "Open link"), x.job && x.run.status === "queued" && then("Cancel it", `Cancel “${x.title}”? No bot will do it.`, "job-remove", { id: x.job.id }, "Cancelled"), d && d.status !== "started" && then("Take it back", "", "undecide", { id: d.id }, "Back with you"),
      d?.status === "started" && Date.now() - Date.parse(d.at) > 108e5 && then("Put back", `${name(d.bot)} picked this up but never reported back. It may already have done it, so check first. Put it back?`, "undecide", { id: d.id }, "Back with you"),
      t?.here && t.started && then("Put back", `Let another run start “${t.title}”? ${name(t.startedBy)} may already have done part of it, so check first.`, "task-back", { agent: t.to, id: t.id }, "Put back"), t?.here && then("Cancel it", `Cancel “${t.title}”? No bot will do it.`, "task-cancel", { agent: t.to, id: t.id }, "Cancelled")));
}
/** One piece of work. Anything waiting for you can be approved without opening it. */
function tile(x) {
  const i = x.item, quick = i && i.can && !i.blocked && !i.suggestion?.flow && !["preferences", "agent-fixes"].includes(i.agent);
  return el("article", { class: `tile2${x.col === "done" ? " past" : ""}` }, el("button", { class: "t-open", type: "button", onclick: () => pieceSheet(x) }, el("strong", {}, x.title),
      el("span", { class: "by s m" }, x.from ? [face(x.from, AGENT, "tiny"), icon("link"), face(x.agent, AGENT, "tiny"), x.agent] : [face(x.icon ?? x.agent, AGENT, "tiny"), x.icon ? "multi-stage" : x.agent], el("em", {}, name(x.bot))),
      i?.draft && !["preferences", "agent-fixes"].includes(i.agent) && el("span", { class: "peek s m" }, i.draft), x.note && el("span", { class: "s " + (x.tone === "red" ? "err" : "m") }, dot(x.tone), x.note)),
    x.flow && x.col === "you" && el("div", { class: "pair2" }, el("button", { class: "btn pri", type: "button", onclick: () => pieceSheet(x) }, "Open")),
    i && el("div", { class: "pair2" }, quick && el("button", { class: "btn pri", type: "button", onclick: act(async () => {
      if (i.words.how === "copy") await navigator.clipboard.writeText(edits.get(`${i.agent}/${i.id}`)?.text ?? i.draft);
      const kept = edits.get(`${i.agent}/${i.id}`) ?? {};
      try { await api("decide", { agent: i.agent, id: i.id, action: "approve", text: kept.text ?? i.draft, subject: kept.subject ?? i.subject }); edits.delete(`${i.agent}/${i.id}`); } finally { await load(); }
      say(i.words.how === "copy" ? "Copied, and added to Pending" : "Added to Pending");
    }) }, i.agent === "jobs" ? "Apply for me" : "Approve"), el("button", { class: "btn", type: "button", onclick: () => pieceSheet(x) }, "Review")));
}
const COLS = [["stop", "Breaks", "stop"], ["you", "Needs approval", "ask"], ["pending", "Pending", "start"], ["bots", "Bot to bot", "agent"], ["done", "Finished", "write"]];
function pipeline(all) {
  const hit = all.filter((x) => (!pf.bot || x.bot === pf.bot) && (!pf.agent || x.agent === pf.agent || x.from === pf.agent)), rank = { red: 0, amber: 1 };
  const held = S.pending.filter((d) => d.status === "held" && (!pf.bot || d.bot === pf.bot) && (!pf.agent || d.agent === pf.agent));
  const whole = { you: () => listSheet("Needs approval", "", forYou), pending: () => listSheet("Pending", "", pending), bots: () => listSheet("Bot to bot", "", botToBot), done: () => listSheet("Finished", "", finished) };
  const broken = S.trouble.filter((x) => (!pf.agent || x.agent === pf.agent) && (!pf.bot || !x.agent || agent(x.agent)?.bot === pf.bot)), cols = COLS.filter(([id]) => id !== "done" || pf.done);
  const breaks = () => el("section", { class: "lane2 k-stop" + (broken.length ? "" : " calm"), "aria-label": "Breaks" }, el("header", {}, el("i", { class: "sq" }), el("h3", {}, "Breaks"), el("span", { class: "pin" }, broken.length.toLocaleString())),
    broken.map((x) => el("button", { class: "tile2 broke", type: "button", onclick: () => breakSheet(x) }, x.agent && el("span", { class: "by s m" }, face(x.agent, AGENT, "tiny"), x.agent), el("strong", {}, x.agent ? x.title.replace(`${x.agent}: `, "") : x.title), el("span", { class: "s " + (beingFixed(x) ? "m" : "err") }, dot(beingFixed(x) ? "amber" : "red"), beingFixed(x) ? "Claude is working on it" : "Needs a fix"))), !broken.length && el("p", { class: "m s none" }, "Nothing is broken."));
  const column = ([id, title, k]) => {
    if (id === "stop") return breaks();
    const mine = hit.filter((x) => x.col === id).sort((a, b) => (id === "done" ? b.at.localeCompare(a.at) : (rank[a.tone] ?? 2) - (rank[b.tone] ?? 2) || a.at.localeCompare(b.at))), by = new Map();
    for (const x of mine) by.set(x.agent, [...(by.get(x.agent) ?? []), x]);
    // Trouble first, then what you just asked for, so a new task is never hidden under "Show all".
    if (id === "bots") mine.sort((a, b) => (b.tone === "red") - (a.tone === "red") || !!(b.job || b.flow) - !!(a.job || a.flow));
    const few = pf.bot && !small.matches ? 8 : 4, rows = small.matches ? 6 : 99, stacks = [...by].sort(([, a], [, b]) => (rank[a[0].tone] ?? 2) - (rank[b[0].tone] ?? 2) || b.length - a.length);
    // Your queue is long, so it is one line per agent, with who sent it. Pressing one opens everything it is waiting on you for.
    const body = id === "you" ? [stacks.slice(0, rows).map(([a, l]) => { const red = l.filter((x) => x.tone === "red"); return el("button", { class: "ask-row", type: "button", onclick: () => (l[0].item ? review(a) : pieceSheet(l[0])) }, face(l[0].icon ?? a), el("span", {}, el("strong", {}, a), el("span", { class: "s m" }, l[0].item ? `Sent by ${senders(l.filter((x) => x.item).map((x) => x.item))}` : l[0].note), red.length > 0 && el("span", { class: "s err" }, l[0].item ? `${red.length} urgent` : "")), el("b", {}, l.length.toLocaleString())); }), stacks.length > rows && el("button", { class: "more s", type: "button", onclick: whole.you }, `Show all ${stacks.length} jobs`)]
      : [mine.slice(0, few).map(tile), mine.length > few && el("button", { class: "more s", type: "button", onclick: whole[id] }, `Show all ${mine.length}`)];
    return el("section", { class: `lane2 k-${k}`, "aria-label": title }, el("header", {}, el("i", { class: "sq" }), el("h3", {}, title), el("button", { type: "button", class: "pin", "aria-label": `Open all of ${title}`, onclick: whole[id] }, mine.length.toLocaleString())),
      id === "pending" && held.length > 0 && el("button", { class: "btn blue full", type: "button", onclick: act(async () => {
        const to = [...new Set(held.map((d) => d.bot))]; if (!confirm(`Send ${n(held.length, "answer")} to ${to.map(name).join(" and ")}?`)) return;
        try { const { sent } = await api("send-held", { bot: pf.bot, agent: pf.agent }); say(`${n(sent, "answer")} sent`); } finally { await load(); }
      }) }, `Send all ${held.length}`), body, !mine.length && el("p", { class: "m s none" }, { you: "Nothing needs you.", pending: "Your answers collect here until you send them.", bots: "No bot is waiting on another.", done: "Nothing in the last 7 days." }[id]));
  };
  if (small.matches) {
    const marks = cols.map(([id, title, k]) => el("button", { type: "button", class: `k-${k}` }, el("strong", { class: id === "stop" && broken.length ? "err" : "" }, (id === "stop" ? broken : hit.filter((x) => x.col === id)).length.toLocaleString()), el("span", {}, title)));
    return el("div", { class: "pipe-pile" }, el("div", { class: "marks" }, marks), pile("pipe", cols.map(column), marks));
  }
  return el("div", { class: `pipe flow-x${cols.length > 4 ? " five" : ""}`, tabindex: "0", role: "group", "aria-label": "Task pipeline" }, cols.map(column));
}
/** How one bot is doing. Done counts the last 7 days, against everything still open. */
function health(b, all) {
  const mine = all.filter((x) => x.bot === b.id), done = mine.filter((x) => x.col === "done").length, open_ = mine.length - done, busy = mine.filter((x) => ["pending", "bots"].includes(x.col) && x.tone === "green"), wait = mine.filter((x) => x.col === "you").length;
  const [c, t] = !canRun(b.id) ? ["", "Not set up"] : busy.length ? ["new", "Working"] : wait ? ["amber", "Needs you"] : ["", "Idle"];
  return { mine, done, open: open_, busy, wait, c, t };
}
/** What is left of a bot's plan, and a way to read it again. */
function usagePart(id) {
  const u = reading(id), at = u?.at && `Read ${ago(u.at)}`, asking = S.usage.asking.includes(S.usage.from[id]);
  return el("div", { class: "left" }, el("div", { class: "lims" }, u?.meters.length ? u.meters.map((m) => el("div", { class: "lim" }, limit(m))) : el("div", { class: "lim" }, el("span", { class: "lim-t s" }, el("span", { class: "m" }, "Usage left"), el("strong", {}, "–")), el("span", { class: "meter" }))), el("p", { class: "s m" }, asking ? "Asking now" : u?.problem || at || "Not read yet"), usageTap(id));
}
/** Everything about one bot, in tabs: its jobs, and what it can reach. */
function botSheet(id, tab = "jobs") {
  const b = B(id), h0 = health(b, pieces()), can = S.reach.find((x) => x.id === id)?.can;
  const d = listSheet([b.name, editFace(id, BOT, "big2", b.name)], h0.t, () => {
    const h = health(b, pieces()), log = S.logins[id], rows = S.agents.filter((a) => a.home && a.bot === id).map((a) => ({ a, you: h.mine.filter((x) => x.item && x.agent === a.name), busy: h.mine.filter((x) => ["pending", "bots"].includes(x.col) && x.agent === a.name) })).sort((x, y) => y.you.length - x.you.length || y.busy.length - x.busy.length || x.a.name.localeCompare(y.a.name)), asks = h.mine.filter((x) => x.item).length;
    const jobs = () => (rows.length ? el("div", { class: "box flat" }, rows.map(({ a, you, busy }) => { const its = lines().find((x) => x.agent === a), stuck = busy.some((x) => x.tone === "red"); return el("button", { class: "ask-row in-box", type: "button", disabled: !you.length && !its, onclick: () => (you.length ? review(a.name, "", id) : lineSheet(its, "about", [b.name, () => botSheet(id)])) }, face(a.name), el("span", {}, el("strong", {}, a.name), el("span", { class: "s " + (stuck ? "err" : you.length ? "" : "m") }, [you.length && `${you.length} ${you.length === 1 ? "needs" : "need"} you`, busy.length && `${busy.length} in progress${stuck ? ", one is stuck" : ""}`].filter(Boolean).join(", ") || "Nothing open")), you.length > 0 && el("b", {}, you.length.toLocaleString())); })) : el("p", { class: "m" }, "No agents run here yet."));
    const apps = Object.entries(log.apps), tools = () => [el("div", { class: "top" }, el("p", { class: "m" }, apps.length ? `What ${b.name} last said it can open.` : `${b.name} hasn’t reported its tools yet.`), canRun(id) && el("button", { class: "btn", type: "button", disabled: log.asking, onclick: change("logins", { bot: id }, `Asked ${b.name}`) }, log.asking ? "Checking now" : apps.length ? "Check again" : "Check now")),
      apps.length > 0 && el("ul", { class: "apps" }, apps.map(([app, c]) => el("li", {}, face(app, APP), el("span", {}, el("strong", {}, app), el("span", { class: "s m" }, { yes: "Can read and change", read: "Can only read", no: "Not signed in" }[c] ?? "Not checked")), dot(REACH[c][0]))))];
    return [!canRun(id) && el("p", { class: "note" }, `${b.name} isn’t set up yet. `, el("button", { class: "more s", type: "button", onclick: () => { $("sheet")?.close(); setup("bot-" + id); } }, "Set it up")), usagePart(id),
      tabs(b.name, [["jobs", "Jobs", asks, jobs], ["tools", "Tools", apps.length, tools]], tab, (k) => { tab = k; $("sheet").redraw(); $("sheet").querySelector("[aria-selected=true]")?.focus({ preventScroll: true }); },
        el("button", { class: "to-chat", type: "button", disabled: !can, title: can ? "" : "Not set up yet", "aria-label": `Chat with ${b.name}`, onclick: () => { $("sheet")?.close(); talk.to = new Set([id]); talk.agent = ""; openTalk(); } }, sign("chat"), "Chat"))];
  });
  return d;
}
/** A new task for one bot: what, who and when. One that runs once goes to the bot straight away. */
function soloForm(was = {}) {
  const held = [], shelf = el("div", { class: "shelf" }), draw = () => shelf.replaceChildren(...[chips(held, held, draw), el("button", { class: "btn", type: "button", disabled: held.length >= MOST, onclick: () => up.pick() }, icon("plus"), held.length ? "Add another" : "Add files"), el("span", { class: "s m" }, `${held.length} of ${MOST}, up to 5 MB each`)].filter(Boolean)), up = attach(held, draw); draw();
  let timed = false; const able = ready(), all = pieces(), w = whenPicker(null, "Repeats"); w.nodes[0].querySelector("[value=none]").remove();
  const start = able.find((b) => b.id === pf.bot) ?? able[0], go_ = el("button", { class: "btn blue" }), soon = el("p", { class: "s m" }), model = el("label", { class: "s" }, "Model", el("select", { name: "model" }, Object.entries(MODEL).map(([k, [t_, d]]) => el("option", { value: k, selected: k === "sonnet" }, `${t_}: ${d.toLowerCase()}`)))), times = el("div", { class: "form fields" }, w.nodes), timesNote = el("p", { class: "s m", hidden: true }, "They go with every run, until you change them in Schedules.");
  const show = () => {
    const id = f.elements.bot.value, off = !!id && !B(id).runs, often = f.querySelector("[value=often]");
    // Claude and ChatGPT do one-off tasks. Schedules belong to the always-on bots.
    if (off && timed) { timed = false; f.querySelector("[value=once]").checked = true; }
    often.disabled = off; often.parentElement.classList.toggle("no", off); often.parentElement.querySelector(".m").textContent = off ? `${name(id)} doesn’t take schedules` : "Repeats on the days you pick";
    model.hidden = id !== "claude"; times.hidden = timesNote.hidden = !timed; go_.textContent = timed ? "Add schedule" : "Start task"; go_.disabled = !id;
    soon.textContent = !id ? "Set up a bot in Settings first." : timed ? "It’s on as soon as you add it. Pause it any time in Schedules." : `${name(id)}: ${B(id).soon[0].toLowerCase()}${B(id).soon.slice(1)}.`; };
  const part = (t_, ...kids) => el("div", { class: "step", role: "group", "aria-label": t_ }, el("h3", {}, t_), kids), choice = (group, value, on, off, ...kids) => el("label", { class: "choice" + (off ? " no" : "") }, el("input", { type: "radio", name: group, value, checked: on, disabled: off }), kids);
  const f = el("form", { class: "form newtask", onchange: (e) => { if (e.target.name === "kind") timed = e.target.value === "often"; show(); }, onsubmit: act(async () => {
    const v = (k) => f.elements[k].value, body = { instructions: v("what"), name: v("name"), bot: v("bot"), model: v("model"), files: up.ids(), ...(timed && { when: w.read() }) };
    if (!up.ready()) throw Error("Still adding your file. Try again in a moment.");
    go_.disabled = true; let note = ""; try { note = (await api("task-add", body)).note; } finally { go_.disabled = false; }
    $("sheet")?.close(); await load(); say(note || (timed ? "Added to Schedules" : `Sent to ${name(body.bot)}`));
  }) }, part("Name", el("input", { name: "name", required: true, maxlength: "70", "aria-label": "Name", autocomplete: "off", placeholder: "For example: Toronto fintech hiring list" })), part("What should it do?", el("textarea", { name: "what", rows: "5", required: true, "aria-label": "What should it do?", placeholder: "For example: find 10 Toronto fintech companies hiring for sales, with a link to each posting" })),
    part("Files", el("div", { ondragover: (e) => e.preventDefault(), ondrop: (e) => { e.preventDefault(); up.add([...e.dataTransfer.files]); } }, shelf, up.input), timesNote),
    part("Who does it?", el("div", { class: "choices" }, S.bots.map((b) => { const ok = able.includes(b); return choice("bot", b.id, b === start, !ok, face(b.id, BOT), el("span", {}, el("strong", {}, b.name), el("span", { class: "s m" }, ok ? health(b, all).t : "Not set up"))); })), model),
    part("When?", el("div", { class: "choices two" }, choice("kind", "once", true, false, el("span", {}, el("strong", {}, "Once, now"), el("span", { class: "s m" }, "A single run"))), choice("kind", "often", false, false, el("span", {}, el("strong", {}, "On a schedule"), el("span", { class: "s m" }, "Repeats on the days you pick")))), times),
    el("div", { class: "sendbar" }, soon, go_));
  f.elements.name.value = was.name ?? ""; f.elements.what.value = was.what ?? ""; show(); return f;
}
const formPart = (t_, ...kids) => el("div", { class: "step", role: "group", "aria-label": t_ }, el("h3", {}, t_), kids);
/** A job that goes through several bots in order. Each stage is one bot and what it does. `f` is one to change, or a plan. */
function chainForm(f = {}) {
  const held = [...(f.files ?? [])], shelf = el("div", { class: "shelf" }), up = attach(held, () => files()), files = () => shelf.replaceChildren(...[chips(held, held, files), el("button", { class: "btn", type: "button", disabled: held.length >= MOST, onclick: () => up.pick() }, icon("plus"), held.length ? "Add another" : "Add files"), el("span", { class: "s m" }, `${held.length} of ${MOST}, up to 5 MB each. Every stage can open them.`)].filter(Boolean)); files();
  const timed0 = !!f.when && (f.when.days.length > 0 || f.when.monthday > 0), w = whenPicker(timed0 ? f.when : null, "Repeats"); w.nodes[0].querySelector("[value=none]").remove();
  let timed = timed0; const able = ready(), stages = (f.stages ?? [{ bot: able[0]?.id ?? "", what: f.what ?? "" }, { bot: able[1]?.id ?? able[0]?.id ?? "", what: "" }]).map((s) => ({ ...s }));
  const list = el("ol", { class: "chain edit-chain" }), times = el("div", { class: "form fields" }, w.nodes), go_ = el("button", { class: "btn blue" }), soon = el("p", { class: "s m" });
  const draw = () => {
    list.replaceChildren(...stages.map((s, k) => el("li", {}, el("span", { class: "no" }, k + 1), el("div", { class: "stage-card" }, el("div", { class: "top" }, face(s.bot, BOT), el("select", { "aria-label": `Bot for stage ${k + 1}`, onchange: (e) => { s.bot = e.target.value; draw(); } }, S.bots.map((b) => { const no = !able.includes(b) ? "not set up" : timed && !b.runs ? "one-time jobs only" : ""; return el("option", { value: b.id, selected: b.id === s.bot, disabled: !!no }, b.name + (no ? ` (${no})` : "")); })),
        k > 0 && tap("send", `Move stage ${k + 1} up`, () => { [stages[k - 1], stages[k]] = [stages[k], stages[k - 1]]; stages[0].ask = false; draw(); }), stages.length > 2 && tap("bin", `Take out stage ${k + 1}`, () => { stages.splice(k, 1); stages[0].ask = false; draw(); })),
      el("textarea", { rows: k ? "3" : "4", required: true, "aria-label": `What stage ${k + 1} does`, placeholder: k ? "What it does with what the stage before made" : "What the first bot does, and what it hands on", oninput: (e) => { s.what = e.target.value; s.title = ""; } }, s.what),
      s.bot === "claude" && el("label", { class: "s" }, "Model", el("select", { onchange: (e) => (s.model = e.target.value) }, Object.entries(MODEL).map(([m, [t_, d]]) => el("option", { value: m, selected: m === (s.model ?? "sonnet") }, `${t_}: ${d.toLowerCase()}`)))),
      k > 0 && el("label", { class: "tick s" }, el("input", { type: "checkbox", checked: !!s.ask, onchange: (e) => (s.ask = e.target.checked) }), "Wait for my OK before this stage starts")))));
    add.disabled = stages.length >= 8; times.hidden = !timed; go_.textContent = f.edit ? "Save" : timed ? "Add schedule" : "Start";
    soon.textContent = able.length ? (f.edit ? "" : timed ? "On as soon as you add it. Pause it any time in Schedules." : "The first bot starts right away.") : "Set up a bot in Settings first.";
  };
  const add = el("button", { class: "btn", type: "button", onclick: () => { stages.push({ bot: stages.at(-1).bot, what: "" }); draw(); list.lastChild.querySelector("textarea").focus(); } }, icon("plus"), "Add a stage");
  const choice = (v, on, a, b) => el("label", { class: "choice" }, el("input", { type: "radio", name: "kind", value: v, checked: on }), el("span", {}, el("strong", {}, a), el("span", { class: "s m" }, b)));
  const form = el("form", { class: "form newtask", onchange: (e) => { if (e.target.name === "kind") { timed = e.target.value === "often"; draw(); } }, onsubmit: act(async () => {
    if (!up.ready()) throw Error("Still adding your file. Try again in a moment.");
    const bad = timed && stages.find((s) => !B(s.bot)?.runs); if (bad) throw Error(`${name(bad.bot)} only does one-time jobs. Pick another bot for its stage.`);
    const { note } = await api("flow-save", { id: f.id, item: f.item, name: form.elements.name.value, stages, files: up.ids(), ...(timed && { when: w.read() }) });
    $("sheet")?.close(); await load(); say(note || (f.edit ? "Saved" : timed ? "Added to Schedules" : `Sent to ${name(stages[0].bot)}`));
  }) }, formPart("Name", el("input", { name: "name", required: true, maxlength: "70", "aria-label": "Name", autocomplete: "off", value: f.name ?? "", placeholder: "For example: weekly brand assets" })),
    formPart("Stages", list, el("div", { class: "shelf" }, add)), formPart("Files", shelf, up.input),
    formPart("When?", el("div", { class: "choices two" }, choice("once", !timed, f.edit ? "Only when I run it" : "Once, now", "A single run"), choice("often", timed, "On a schedule", "Repeats on the days you pick")), times), el("div", { class: "sendbar" }, soon, go_));
  draw(); return form;
}
/** Only what you want at the end. Claude works out the stages, and nothing runs until you have checked them. */
function askForm(was = {}) {
  const ok = canRun("claude"), f = el("form", { class: "form newtask", onsubmit: act(async () => { await api("flow-plan", { name: f.elements.name.value, goal: f.elements.goal.value }); $("sheet")?.close(); await load(); }, "Claude is planning it. The plan comes to Needs approval") },
    formPart("Name", el("input", { name: "name", required: true, maxlength: "70", "aria-label": "Name", autocomplete: "off", value: was.name ?? "", placeholder: "For example: weekly brand assets" })),
    formPart("What do you want to end up with?", el("textarea", { name: "goal", rows: "7", required: true, "aria-label": "What do you want to end up with?", placeholder: "For example: every Monday, Muse gathers brand material from the web, Duet turns it into three assets with my brand files, and Grok Bot drafts an X post with the best one for me to approve" }, was.what ?? "")),
    el("p", { class: "s m" }, "Claude picks the bots and writes each stage’s instructions. It comes to Needs approval, where you can change anything before it starts."), el("div", { class: "sendbar" }, el("p", { class: "s m" }, ok ? "Uses one run of your Claude plan." : "Set up Claude in Settings first."), el("button", { class: "btn blue", disabled: !ok }, "Ask Claude to plan it")));
  return f;
}
/** Anything new to do: for one bot, for several in order, or for Claude to work out. */
function taskSheet(kind = "solo") {
  const KINDS = [["solo", "One bot", soloForm], ["chain", "Several bots", chainForm], ["ask", "Claude plans it", askForm]], box = el("div");
  const draw = () => { const f = box.querySelector("form"), was = f ? { name: f.elements.name.value, what: (f.elements.what ?? f.elements.goal ?? f.querySelector(".edit-chain textarea"))?.value } : {}; box.replaceChildren(KINDS.find(([k]) => k === kind)[2](was)); pick.style.setProperty("--at", KINDS.findIndex(([k]) => k === kind)); [...pick.children].forEach((b, k) => b.setAttribute("aria-pressed", String(KINDS[k][0] === kind))); };
  const pick = el("div", { class: "seg wide-seg", role: "group", "aria-label": "Kind of task" }, KINDS.map(([k, t_]) => el("button", { type: "button", onclick: () => { kind = k; draw(); } }, t_)));
  sheet("Add a task", "", pick, box).classList.add("roomy"); draw(); if (!coarse.matches) box.querySelector("[name=name]").focus();
}
/** A plan from Claude, or another bot, ready to check, change and start. */
function planSheet(i) {
  const g = i.suggestion;
  sheet([i.title, face("multi-stage", AGENT, "big2")], `Planned by ${name(i.sentBy)}. Nothing runs until you start it`, g.why && el("p", {}, g.why), chainForm({ ...g.flow, item: i.id }),
    el("div", { class: "bar" }, el("button", { class: "btn", type: "button", onclick: act(async () => { if (!confirm(`Delete the plan “${i.title}”?`)) return; await api("decide", { agent: i.agent, id: i.id, action: "skip" }); await api("send-held", { agent: i.agent }); $("sheet")?.close(); await load(); }, "Deleted") }, "Delete the plan"))).classList.add("roomy");
}
const small = matchMedia("(max-width:720px)");
/** Which card is on top of each pile, on a phone. */
const tops = { bots: 0, runs: 0, pipe: 0 };
/** A pile of cards to swipe through. `marks` are the buttons under or over it that jump to one. */
function pile(key, cards, marks) {
  const many = cards.length;
  if (tops[key] >= many) tops[key] = 0;
  const lay = () => { cards.forEach((c, k) => { const at = (k - tops[key] + many) % many; Object.assign(c.style, { zIndex: String(many - at), transform: `translateY(${Math.min(at, 2) * 11}px) scale(${1 - Math.min(at, 2) * .05})`, opacity: at > 2 ? "0" : "1", transition: "" }); c.inert = at > 0; }); marks.forEach((d, k) => d.setAttribute("aria-current", String(k === tops[key]))); };
  marks.forEach((d, k) => (d.onclick = () => { tops[key] = k; lay(); }));
  for (const c of cards) {
    let from = null, dx = 0;
    c.addEventListener("pointerdown", (e) => { from = e.clientX; dx = 0; delete c.dataset.moved; });
    c.addEventListener("pointermove", (e) => { if (from === null) return; dx = e.clientX - from; if (Math.abs(dx) < 8 && !c.dataset.moved) return; if (!c.dataset.moved) { c.dataset.moved = "1"; c.setPointerCapture(e.pointerId); } c.style.transition = "none"; c.style.transform = `translateX(${dx}px) rotate(${dx / 28}deg)`; });
    const end = () => { if (from === null) return; from = null; if (Math.abs(dx) > 56) { const way = dx < 0 ? 1 : -1; c.style.transition = "transform .18s ease-out"; c.style.transform = `translateX(${-way * 115}%) rotate(${-way * 10}deg)`; setTimeout(() => { tops[key] = (tops[key] + way + many) % many; lay(); }, 150); } else lay(); };
    c.addEventListener("pointerup", end); c.addEventListener("pointercancel", end);
    // Letting go after a swipe must not press whatever is under the finger.
    c.addEventListener("click", (e) => { if (c.dataset.moved) { e.stopPropagation(); e.preventDefault(); } }, true);
  }
  lay(); return el("div", { class: "deck2" }, cards);
}
/** One small card per bot: how many jobs it has, and a red dot when one of them needs a look. */
function roster(all) {
  const bots = S.bots.filter((b) => b.runs || all.some((x) => x.bot === b.id));
  return el("div", { class: "minis" }, bots.map((b) => {
    const mine = all.filter((x) => x.bot === b.id), chains = S.flows.filter((f) => !f.once && f.stages.some((s) => s.bot === b.id)), bad = mine.filter((x) => x.state === "red" || (x.state === "amber" && x.last)).length + S.flowRuns.filter((r) => r.status === "stuck" && r.stages[r.step]?.bot === b.id).length, c = mine.length + chains.length;
    return el("button", { class: "mini", type: "button", title: bad ? `${bad} ${bad === 1 ? "needs" : "need"} a look` : "Nothing needs a look", onclick: () => botSheet(b.id) }, face(b.id, BOT), el("span", {}, el("strong", {}, b.name), el("span", { class: "s m" }, c ? n(c, "job") : canRun(b.id) ? "No jobs" : "Not set up")), el("span", { class: "flag-dot" + (bad ? " red" : ""), role: "img", "aria-label": bad ? `${bad} ${bad === 1 ? "needs" : "need"} a look` : "Nothing needs a look" }));
  }));
}
/** Bot cards: side by side, or a pile to swipe through on a phone. */
function deckOf(key, bots, cards) {
  if (!small.matches) return el("div", { class: "team" }, cards);
  const dots = bots.map((b) => el("button", { type: "button", "aria-label": b.name }));
  return el("div", { class: "pilebox" }, pile(key, cards, dots), el("div", { class: "dots2" }, dots));
}
/** The last reading of a bot's plan. A limit that has reset since then no longer says anything about now. */
const reading = (id) => S.usage.readings.find((u) => u.bot === S.usage.from[id]);
const span = (ms) => { const m = Math.max(1, Math.ceil(ms / 6e4)), d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60); return d ? `${d}d ${h}h` : h ? `${h}h ${m % 60}m` : `${m}m`; };
const ago = (t) => { const ms = Date.now() - Date.parse(t); return ms < 6e4 ? "just now" : `${span(ms)} ago`; };
/** The countdown, kept current by the clock below without drawing the page again. */
const untilReset = (t) => { const ms = Date.parse(t) - Date.now(); return ms > 0 ? `Resets in ${span(ms)}` : "Reset since, refresh to see"; };
setInterval(() => { for (const e of document.querySelectorAll("[data-resets]")) e.textContent = untilReset(e.dataset.resets); }, 30_000);
/** One limit: what is left, a bar as long as what is left, and the countdown. */
function limit(m, label = m.label) {
  const over = m.resets && Date.parse(m.resets) <= Date.now(), left = 100 - m.used;
  return [el("span", { class: "lim-t s" }, el("span", { class: "m" }, label), el("strong", { class: "num" }, over ? "–" : `${left}% left`)),
    el("span", { class: "meter", role: "img", "aria-label": over ? "Not known since it reset" : `${left}% left` }, el("i", { style: `width:${over ? 0 : left}%` })),
    el("span", { class: "s m lim-r", ...(m.resets && { "data-resets": m.resets, title: when(m.resets) }) }, m.resets ? untilReset(m.resets) : m.detail)];
}
const usageAt = () => S.usage.readings.map((u) => u.at).filter(Boolean).sort().at(-1);
/** Asks one bot, or every bot when none is named. It only ever runs when pressed, never when the page opens. */
const usageTap = (id = "") => {
  const from = S.usage.from[id] ?? "", on = id ? S.usage.asking.includes(from) : S.usage.asking.length > 0, at = id ? reading(id)?.at : usageAt(), what = id ? `${name(id)}’s usage` : "all usage";
  const b = tap("redo", on ? `Asking for ${what}` : from && !canRun(from) ? `Set up ${name(from)} in Settings first` : `Refresh ${what}${at ? `. Last read ${ago(at)}` : ""}`, on || (from && !canRun(from)) ? null : act(async () => { const { asked } = await api("usage", { bot: id }); await load(); say(id ? `Asked ${name(from)}` : `Asked ${n(asked, "bot")}`); }));
  b.classList.toggle("turn", on); return b;
};
/** One card per bot. On a phone they are a pile: swipe to go through it, tap to open one. */
function team(all) {
  return deckOf("bots", S.bots, S.bots.map((b) => {
    const h = health(b, all), tones = h.mine.filter((x) => x.col === "you").map((x) => x.tone), worst = ["red", "amber", "green"].find((t) => tones.includes(t)) ?? "amber";
    return el("div", { class: "matebox" }, el("button", { class: "mate", type: "button", onclick: () => botSheet(b.id) }, face(b.id, BOT, "big2"), el("strong", {}, b.name),
      el("span", { class: "s now" + (h.wait ? "" : " m") }, dot(h.wait ? worst : ""), h.wait ? `${h.wait.toLocaleString()} waiting for you` : h.busy.length ? "Working" : h.t)));
  }));
}
/** Who the next message goes to. The same choice decides whose messages show. */
const BIGGEST = 5 * 1024 * 1024, MOST = 4, bytes = (b) => (b < 1e6 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1048576).toFixed(1)} MB`);
/** Files being added to a message or a task. They go up as soon as they are picked, and count only once it is sent. */
function attach(held, changed) {
  const add = async (list) => {
    for (const f of list) {
      if (held.length >= MOST) { say(`Up to ${MOST} files at a time`); break; }
      if (f.size > BIGGEST) { say(`${f.name} is over 5 MB`); continue; }
      const x = { name: f.name || "Pasted picture.png", size: f.size, busy: true }; held.push(x); changed();
      try {
        const res = await fetch("/api/file", { method: "POST", headers: { "Content-Type": f.type || "application/octet-stream", "X-File-Name": encodeURIComponent(x.name) }, body: f }), d = await res.json().catch(() => ({ error: "That file didn’t go through. Try again." }));
        if (!res.ok) throw Error(d.error);
        Object.assign(x, d, { busy: false });
      } catch (e) { const at = held.indexOf(x); if (at >= 0) held.splice(at, 1); say(e.message === "Failed to fetch" ? "You’re offline. Check your connection." : e.message); }
      changed();
    }
  };
  const input = el("input", { type: "file", multiple: true, hidden: true, "aria-label": "Add files", onchange: (e) => { add([...e.target.files]); e.target.value = ""; } });
  return { add, input, pick: () => input.click(), ready: () => !held.some((x) => x.busy), ids: () => held.map((x) => x.id).filter(Boolean) };
}
/** Files as small labels. With `held` they can be taken off again, otherwise they open. */
const chips = (l, held, changed) => l.length > 0 && el("div", { class: "files" }, l.map((f) => held
  ? el("span", { class: "file" + (f.busy ? " busy" : "") }, icon("doc"), el("span", {}, f.name), el("span", { class: "m" }, f.busy ? "Adding…" : bytes(f.size)), el("button", { type: "button", "aria-label": `Take off ${f.name}`, onclick: () => { const at = held.indexOf(f); if (at >= 0) held.splice(at, 1); changed(); } }, icon("x")))
  : f.gone ? el("span", { class: "file gone", title: "It went to the bot, so it isn’t kept here any more" }, icon("doc"), el("span", {}, f.name), el("span", { class: "m" }, "Cleared"))
  : el("a", { class: "file", href: "/api/file?id=" + encodeURIComponent(f.id), target: "_blank", rel: "noreferrer" }, icon("doc"), el("span", {}, f.name), el("span", { class: "m" }, bytes(f.size)))));
const talk = { to: new Set(), agent: "", low: false, open: false, files: [] };
try { const was = localStorage.getItem("ask-bots"); if (was) for (const id of was.split(",")) talk.to.add(id); } catch { /* it only remembers who you wrote to last */ }
let ears;
/** The bar at the bottom of every page. Writing in it opens the conversation above it. */
function openTalk() { const was = talk.open; talk.open = true; talk.low = true; drawTalk(); if (!was && !matchMedia("(prefers-reduced-motion:reduce)").matches) $("talk")?.querySelector(".convo")?.animate([{ opacity: 0, transform: "translateY(16px) scale(.97)" }, { opacity: 1, transform: "none" }], { duration: 240, easing: "cubic-bezier(.22,1,.36,1)" }); if (!coarse.matches) $("say")?.focus({ preventScroll: true }); }
function shutTalk() { if (!talk.open) return; talk.open = false; if (document.activeElement?.id === "say") document.activeElement.blur(); clearTimeout(ears); drawTalk(); }
/** Your browser's own dictation. It costs nothing and uses none of a bot's plan. Browsers without it don't show the button. */
const Hear = window.SpeechRecognition ?? window.webkitSpeechRecognition;
let hearing = null;
function dictate() {
  if (hearing) return hearing.stop();
  const h = (hearing = new Hear()), start = (edits.get("chat") ?? "").trim(); h.lang = navigator.language; h.interimResults = true; h.continuous = true;
  h.onresult = (e) => { const text = [start, [...e.results].map((x) => x[0].transcript).join("").trim()].filter(Boolean).join(" "); edits.set("chat", text); if ($("say")) $("say").value = text; };
  h.onerror = (e) => { if (!["aborted", "no-speech"].includes(e.error)) say(e.error === "not-allowed" ? "Allow the microphone for this page first" : "Dictation isn’t available here"); };
  h.onend = () => { hearing = null; drawTalk(); };
  try { h.start(); } catch { hearing = null; return say("Dictation isn’t available here"); }
  drawTalk();
}
/** How long a bot took, so a slow one shows. */
const took = (m, d) => { const s = Math.round((Date.parse(d.at) - Date.parse(m.at)) / 1000); return !(s >= 0) ? "" : s < 90 ? ` in ${s} sec` : s < 5400 ? ` in ${Math.round(s / 60)} min` : ` in ${Math.round(s / 3600)} hr`; };
const coarse = matchMedia("(pointer:coarse)");
function conversation() {
  const to = talk.to, all = S.reach.filter((b) => b.can);
  for (const id of to) if (!all.some((b) => b.id === id)) to.delete(id);
  const everyone = all.length > 1 && all.every((b) => to.has(b.id)), one = to.size === 1 ? [...to][0] : "", again = () => drawTalk();
  const people = el("select", { "aria-label": "Which bot", class: "who2", onchange: (e) => { to.clear(); for (const b of all) if (e.target.value === "all" || e.target.value === b.id) to.add(b.id); talk.agent = ""; try { localStorage.setItem("ask-bots", [...to].join(",")); } catch { /* only a convenience */ } talk.open = true; talk.low = true; again(); $("say")?.focus({ preventScroll: true }); } },
    !to.size && el("option", { value: "", selected: true, disabled: true }, "Pick a bot"), all.length > 1 && el("option", { value: "all", selected: everyone }, "All bots"),
    [...S.reach].sort((a, b) => b.can - a.can).map((b) => el("option", { value: b.id, selected: b.id === one && !everyone, disabled: !b.can }, b.can ? b.name : `${b.name} (not set up)`)));
  const shown = S.chat.filter((m) => !to.size || (m.who === "you" ? m.to.some((d) => to.has(d.bot)) : to.has(m.who)));
  const note = (d, m) => ({ queued: d.note || (d.bot === "chatgpt" ? "is waiting for you to ask it there" : B(d.bot)?.starts === "check-in" && !B(d.bot).listens ? "is waiting to be picked up" : "will get it in a moment"), started: "has it", ok: `answered${took(m, d)}`, waiting: `has a question${took(m, d)}`, failed: d.note || "couldn’t do it" }[d.status]);
  const line = (m) => (d) => el("p", { class: "m s" }, dot({ ok: "green", waiting: "amber", failed: "red", started: "amber" }[d.status] ?? ""), `${name(d.bot)} `, note(d, m), d.status === "queued" && [" · ", el("button", { class: "more s", type: "button", onclick: change("undecide", { id: d.id }, "Taken back") }, "Take it back")]);
  const row = (m) => m.who === "you" ? el("div", { class: "mine" }, el("div", { class: "msg you" }, m.body), chips(m.files ?? []), m.to.map(line(m)), el("p", { class: "m s" }, [m.agent && `For ${m.agent}`, when(m.at)].filter(Boolean).join(" · ")))
    : el("div", { class: "theirs" + (m.seen ? "" : " fresh") }, el("p", { class: "s" }, el("strong", {}, name(m.who)), el("span", { class: "m" }, ` · ${[m.agent, when(m.at)].filter(Boolean).join(" · ")}`)), el("div", { class: "read" }, md(m.body)));
  const box = el("textarea", { id: "say", rows: "1", "aria-label": "Message", placeholder: everyone ? "Ask all bots" : one ? `Ask ${name(one)}` : "Ask bots", onfocus: () => { if (!talk.open) openTalk(); }, onpaste: (e) => { const l = [...(e.clipboardData?.files ?? [])]; if (l.length) { e.preventDefault(); up.add(l); } } });
  const up = attach(talk.files, again);
  box.value = edits.get("chat") ?? "";
  box.addEventListener("input", () => edits.set("chat", box.value));
  const go_ = el("button", { class: "ico go", "aria-label": "Send", title: "Send" }, icon("send"));
  const send = act(async () => {
    if ((!box.value.trim() && !talk.files.length) || !to.size) { if (!to.size) say("Pick a bot first"); return box.focus(); }
    if (!up.ready()) return say("Still adding your file. Try again in a moment.");
    hearing?.stop();
    const r = await api("say", { text: box.value, to: [...to], agent: one ? talk.agent : "", files: up.ids() }), missed = to.size - r.sent;
    edits.delete("chat"); box.value = ""; talk.files.length = 0; talk.open = true; talk.low = true; await load();
    if (missed) throw Error("Not every bot could be reached. See the note under your message.");
  });
  // A second press while the first is still going would send it twice.
  let going = false;
  const once = async (e) => { e.preventDefault(); if (going) return; going = true; go_.disabled = true; await send(); going = false; if (!coarse.matches) $("say")?.focus({ preventScroll: true }); go_.disabled = false; };
  box.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing && !coarse.matches) once(e); });
  const mine = one ? S.agents.filter((a) => a.bot === one).map((a) => a.name).sort() : [];
  const list = el("div", { class: "chat", role: "log", "aria-label": "Messages" }, shown.length ? shown.map(row) : el("p", { class: "m" }, S.chat.length ? "Nothing with them yet." : all.length ? "Pick one bot or all of them, and write. Each one answers here." : "No bot is set up yet. Connect one in Settings."));
  const fresh = S.chat.filter((m) => !m.seen).length, agents_ = mine.length > 1 && el("select", { "aria-label": "Which agent", class: "m", onchange: (e) => (talk.agent = e.target.value) }, el("option", { value: "" }, "Any agent"), mine.map((a) => el("option", { value: a, selected: a === talk.agent }, a)));
  const form = el("form", { class: "pill2", onsubmit: once, ondragover: (e) => e.preventDefault(), ondrop: (e) => { e.preventDefault(); up.add([...e.dataTransfer.files]); } }, chips(talk.files, talk.files, again), up.input,
    el("div", { class: "pill-row" }, tap("plus", "Attach files, up to 5 MB each", up.pick), box, people, Hear && el("button", { class: "ico mic" + (hearing ? " on" : ""), type: "button", "aria-label": hearing ? "Stop dictating" : "Dictate", title: hearing ? "Stop dictating" : "Dictate", "aria-pressed": String(!!hearing), onclick: dictate }, icon("mic")), go_));
  if (!talk.open) return [fresh > 0 && el("button", { class: "unread2", type: "button", onclick: openTalk }, n(fresh, "new answer")), form];
  if (fresh && !document.hidden) { S.chat.forEach((m) => (m.seen = true)); api("chat-read", {}).catch(() => {}); }
  return [el("div", { class: "convo", role: "dialog", "aria-label": "Ask bots" }, el("div", { class: "talk-h" }, el("h2", {}, "Ask bots"), el("div", { class: "tools" }, agents_, tap("x", "Close", shutTalk))), list, el("p", { class: "m s soon" }, one && !everyone ? B(one).soon : everyone ? "Each one answers on its own. This uses each bot’s plan." : "")), form];
}
/** Draws the bar and, when it is open, the conversation above it. Listens for answers while a bot has something of yours. */
function drawTalk() {
  clearTimeout(ears);
  if (!S || !S.reach.some((b) => b.can)) return $("talk")?.remove();
  const old = $("talk"), log = old?.querySelector(".chat"), low = talk.low || !log || log.scrollTop + log.clientHeight > log.scrollHeight - 60, was = log?.scrollTop ?? 0, typing = document.activeElement?.id === "say" ? [document.activeElement.selectionStart, document.activeElement.selectionEnd] : null;
  const box = old ?? el("aside", { id: "talk", "aria-label": "Ask bots", onkeydown: (e) => { if (e.key === "Escape" && talk.open) { document.activeElement?.blur(); shutTalk(); } } });
  box.classList.toggle("open", talk.open);
  box.replaceChildren(...conversation().filter(Boolean));
  if (!old) document.body.append(box);
  if (talk.open) { box.querySelector(".chat").scrollTop = low ? 1e9 : was; talk.low = false; }
  if (typing && talk.open) { $("say").focus({ preventScroll: true }); $("say").setSelectionRange(...typing); }
  const busy = (d) => ["queued", "started"].includes(d.status) && Date.now() - Date.parse(d.at) < 36e5, last = Math.max(0, ...S.chat.flatMap((m) => m.to.map((d) => (busy(d) ? Date.parse(m.at) : 0))));
  if (!last) return;
  const words = (l) => JSON.stringify(l.map(({ seen, ...m }) => m)), again = () => (ears = setTimeout(look, Date.now() - last < 12e4 ? 2000 : 6000));
  const look = async () => {
    let c = S?.chat;
    if (!document.hidden) try { c = await api("chat"); } catch (e) { if (e.gate) return; }
    if (!S) return;
    // Redrawn only when something is new, so it never interrupts your typing for nothing.
    if (words(c) === words(S.chat)) return again();
    S.chat = c; drawTalk();
  };
  again();
}
document.addEventListener("pointerdown", (e) => { if (talk.open && !$("talk")?.contains(e.target) && !e.target.closest?.("#toast,dialog")) shutTalk(); });
const V = {
  overview() {
    const steps = [["Connect your agents repo", S.repo, "repo"], ["Let Claude report to this app", S.bridged, "connector"], ["Let this app start Claude", B("claude")?.tested, "bot-claude"], ["Turn on phone notifications", S.phones, "alerts"]];
    const left = steps.filter((s) => !s[1]).length, all = S.repo ? pieces() : [], you = all.filter((x) => x.col === "you").length;
    for (const k of ["bot", "agent"]) if (pf[k] && !(k === "bot" ? S.bots.some((b) => b.id === pf.bot) : S.agents.some((a) => a.name === pf.agent))) pf[k] = "";
    const out = [head("Overview", S.repo ? `${n(you, "item")} ${you === 1 ? "needs" : "need"} you` : "")];
    if (left) out.push(el("div", { class: "todo" }, el("h3", {}, `Finish setting up: ${n(left, "step")} left`), el("ul", {}, steps.filter((s) => !s[1]).map(([t, ok, id]) => el("li", {}, el("span", {}, t), !ok && el("button", { class: "btn", onclick: () => setup(id) }, "Set up"))))));
    if (!S.repo) return out;
    out.push(team(all));
    const names = [...new Set(all.flatMap((x) => [x.agent, x.from]).filter(Boolean))].sort(), pick = (k, label, opts) => el("select", { "aria-label": label, onchange: (e) => { pf[k] = e.target.value; go("overview"); } }, el("option", { value: "" }, label), opts.map(([v, t]) => el("option", { value: v, selected: v === pf[k] }, t)));
    out.push(el("section", { class: "stage", id: "pipeline" }, el("div", { class: "stage-h" }, el("h2", {}, "Task pipeline"), el("div", { class: "bar pair" }, el("button", { class: "btn flag", type: "button", "aria-pressed": String(pf.done), onclick: () => { pf.done = !pf.done; try { localStorage.setItem("show-finished", pf.done ? "1" : "0"); } catch { /* only a convenience */ } go("overview"); } }, "Finished", el("span", { class: "m num" }, all.filter((x) => x.col === "done").length.toLocaleString())), (pf.bot || pf.agent) && el("button", { class: "btn", type: "button", onclick: () => { Object.assign(pf, { bot: "", agent: "" }); go("overview"); } }, "Show all"), pick("bot", "All bots", S.bots.map((b) => [b.id, b.name])), pick("agent", "All agents", names.map((a) => [a, a]))), el("button", { class: "btn blue add", type: "button", onclick: () => taskSheet() }, icon("plus"), "Add task")), pipeline(all)));
    return out;
  },

  schedules() {
    const all = lines(), groups = stacks();
    // Trouble comes first. An agent's schedules stay together, and jobs that hand work on are one row that opens.
    const rank = { red: 0, run: 1, amber: 2, green: 3, off: 4, ask: 5 }, blocks = [], in_ = new Set(groups.flatMap((g) => g.list.map((a) => a.name))), own = new Map();
    const worst = (l) => Math.min(...l.map((x) => (x.move ? 0 : rank[x.state])));
    for (const g of groups) { const l = g.list.flatMap((a) => all.filter((x) => x.agent === a)); blocks.push({ at: worst(l), name: g.title, node: stackRow(g, l) }); }
    for (const f of S.flows.filter((x) => !x.once)) blocks.push({ at: S.flowRuns.some((r) => r.flow === f.id && r.status === "stuck") ? 0 : 3, name: f.name, node: flowRow(f) });
    for (const x of all.filter((y) => !in_.has(y.agent?.name))) { const k = x.agent?.name ?? x.key; own.set(k, [...(own.get(k) ?? []), x]); }
    for (const [k, l] of own) blocks.push({ at: worst(l), name: k, node: l.map((x) => line(x)) });
    blocks.sort((a, b) => a.at - b.at || a.name.localeCompare(b.name));
    return [head("Schedules", drafts.size ? `${n(drafts.size, "change")} not saved` : "Press a name to see how it works"), roster(all),
      el("section", { class: "box wide", id: "who" }, el("div", { class: "ln ln-h s m", "aria-hidden": "true" }, ["Job", "Run by", "Repeats", "Time, Toronto", ""].map((t_) => el("span", {}, t_))), blocks.map((b) => b.node))];
  },

  reports() {
    const box = el("div"), uses = (k) => [...new Set(S.reports.map((r) => r[k]))].sort(), draw = () => {
      const days = new Map();
      for (const r of S.reports) if ((!rf.agent || r.agent === rf.agent) && (!rf.bot || r.bot === rf.bot)) days.set(localDay(r.at), [...(days.get(localDay(r.at)) ?? []), r]);
      box.replaceChildren(...(days.size ? [] : [panel("none", "Nothing here yet", "", cell(el("p", {}, "To add one now, tell any connected bot “Save that to my Control Center reports.”")))]), ...[...days].map(([d, l]) => panel("", day(d + "T12:00"), "", l.map(reportRow))));
    };
    const pick = (k, all, show) => { if (!uses(k).includes(rf[k])) rf[k] = ""; return el("select", { "aria-label": all, onchange: (e) => { rf[k] = e.target.value; draw(); } }, el("option", { value: "" }, all), uses(k).map((v) => el("option", { value: v, selected: rf[k] === v }, show(v)))); };
    const picks = el("div", { class: "bar picks pair" }, pick("agent", "All agents", (v) => v), pick("bot", "All bots", name));
    draw();
    return [head("Reports", el("span", { id: "unread" }, unread())), picks, box];
  },

  settings() {
    const val = (f, k) => f.elements[k].value, form = (path, build, done, ...kids) => { const f = el("form", { class: "in", onsubmit: (e) => act(async () => { await api(path, build(f)); await load(); }, done)(e) }, ...kids); return f; };
    const mcp = location.origin + "/mcp", A = { replies: "When a job finishes", problems: "When something breaks or needs your OK", queue: "When something urgent joins the queue", reports: "When a new report arrives" };
    /** Each setting is a line: what it is, its value, what you can do. */
    const box = panel;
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
    const prove = (b) => { const t = S.jobRuns.find((r) => !r.job && r.bot === b.id), ok = !b.connect || b.linked; return el("li", {}, b.starts === "now" || b.listens ? "Test it." : `Test it, then run the check-in in ${b.name}, or wait for the next one.`, el("div", { class: "bar", style: "margin:8px 0" }, el("button", { class: b.tested ? "btn" : "btn pri", type: "button", disabled: !ok, onclick: change("runner-test", { bot: b.id }, b.starts === "now" || b.listens ? "Test sent" : "Waiting for its next check-in") }, b.tested ? "Test again" : "Test it"), el("span", { class: "m s" }, b.tested ? `Ready since ${when(b.tested)}` : ok ? "Not tested yet" : "Paste its webhook first")), t && runRow(t)); };
    const paste = (b) => el("li", {}, `Copy the ${b.connect.urlLabel.toLowerCase()} and ${b.connect.keyLabel.toLowerCase()} from the routine and paste them here. Never put the key in a chat.`,
      form("runner", (f) => ({ bot: b.id, url: val(f, "url"), key: val(f, "key") }), "Saved. Test it next.", field(b.connect.urlLabel, { name: "url", type: "url", required: true, autocomplete: "off" }), field(b.connect.keyLabel, { name: "key", type: "password", required: true, autocomplete: "off" }), el("div", { class: "bar" }, el("button", { class: b.linked ? "btn" : "btn pri" }, b.linked ? "Replace" : "Save"), b.linked && el("button", { class: "btn", type: "button", onclick: change("runner-drop", { bot: b.id }, "Disconnected") }, "Disconnect"))));
    const guide = {
      duet: (b) => {
        const c = S.hub, t = c.test, on = c.state === "listening", late = t?.status === "queued" && !on;
        return [el("p", { class: "m s" }, "Everything, Duet’s main channel, listens for you and passes each request to the channel that does the work."), el("ol", { class: "steps" },
          step("Send this in Duet, in Everything.", c.message, link(b.home, "Open Duet")),
          el("li", {}, "Wake it up. Nothing real happens. Duet should answer within a minute.", el("div", { class: "bar", style: "margin:8px 0" }, el("button", { class: c.tested ? "btn" : "btn pri", type: "button", onclick: change("channel-test", { name: c.name }, on ? "Sent. It should wake within a minute." : "Saved. It runs when Everything connects.") }, c.tested ? "Test again" : "Wake it up")),
            el("p", { class: "s" }, dot(on ? "green" : c.state ? "red" : ""), on ? "Everything is listening." : { stopped: "Everything stopped listening. Send the message in step 1 again.", "can't wait": "Everything connected, but it can’t stay connected. Tell Claude in your build chat." }[c.state] ?? "Everything hasn’t connected yet. Send the message in step 1 first.", c.seen && el("span", { class: "m" }, ` Last heard ${when(c.seen)}.`)),
            t && el("p", { class: "s" }, dot({ ok: "green", failed: "red" }[t.status] ?? "amber"), late ? "The test is saved. It runs as soon as Everything connects." : { queued: "Waiting for Duet to pick it up.", started: "Picked up. Waiting for its answer.", ok: "It woke up and answered.", failed: `Didn’t work: ${t.result}`, waiting: t.result }[t.status])),
          step("Add a doorbell, so this app can wake Duet when it isn’t listening. Send this in Everything.", T.duet.doorbell, link(b.home, "Open Duet")),
          el("li", {}, "Open Claude’s scheduled tasks, pick Control Center doorbell, and press Edit. Under the triggers, add one and choose API, then save.", el("div", { class: "bar", style: "margin:8px 0" }, link("https://claude.ai/code/routines", "Open scheduled tasks"))),
          paste(b),
          el("li", {}, "Test the doorbell. This ends the open call first, so only the doorbell can bring Duet back. If nothing comes, send step 1 again.", el("div", { class: "bar", style: "margin:8px 0" }, el("button", { class: b.tested ? "btn" : "btn pri", type: "button", disabled: !b.linked, onclick: change("runner-test", { bot: "duet" }, "Doorbell rung. Give it a few minutes.") }, b.tested ? "Test again" : "Test doorbell"), el("span", { class: "m s" }, b.tested ? `Works since ${when(b.tested)}` : b.linked ? "Not tested yet. The result shows in step 2" : "Paste its Fire URL first"))))];
      },
      "grok-bot": (b) => [el("ol", { class: "steps" }, step("In the Grok bot you want to see, send this. Press Connect on its card, then sign in with your Control Center password. The page will name cursor.com, which runs Grok Bot’s sign-in.", T["grok-bot"].connect, link(b.home, "Open Grok Bot")), step("Send it this, so its schedules show here.", T["grok-bot"].report), step("In one bot, send this. It makes the routine this app will wake.", T["grok-bot"].work), paste(b), prove(b)), el("p", { class: "m s" }, "Schedules belong to each Grok bot, so do steps 1 and 2 in every bot you want to see.")],
      chatgpt: (b) => [el("ol", { class: "steps" },
        el("li", {}, "On a computer, open ChatGPT’s Plugins page, press the plus button, then Add custom MCP server. Name it Control Center and paste this as the Server URL.", el("pre", { style: "margin:8px 0" }, mcp), el("div", { class: "bar", style: "margin:8px 0" }, copy(mcp, "Copy address"), link(b.home, "Open Plugins"))),
        el("li", {}, "Choose OAuth and leave any client ID or secret empty. Accept the warning, then press Create as a plugin and install it."),
        el("li", {}, "Sign in with your Control Center password. The page will name chatgpt.com."),
        step("Send this in a new chat. It shows whether your plan lets ChatGPT report back, or only read.", T.chatgpt.hello),
        step("Press Test it below, then send this. Send it again whenever you want ChatGPT to collect its work.", T.chatgpt.work), prove(b),
        step("For your files, connect OneDrive further down this page, refresh the plugin in ChatGPT, then send this.", T.chatgpt.onedrive)),
        el("p", { class: "m s" }, "ChatGPT may ask you to confirm each time it saves something. After this app gets new tools, open the plugin’s settings in ChatGPT and refresh it.")],
      dots: (b) => { const at = mcp + b.door.slice(4); return [el("p", { class: "m s" }, "Your always-on agent in ChatGPT. ChatGPT lets it be woken twice an hour, and each time it collects everything waiting. It shares ChatGPT’s sign-in, so it gets its own plugin with its own address."), el("ol", { class: "steps" },
        el("li", {}, "On a computer, open ChatGPT’s Plugins page, press the plus button, then Add custom MCP server. Name it Control Center Dots and paste this as the Server URL. Keep the plugin you have for ChatGPT.", el("pre", { style: "margin:8px 0" }, at), el("div", { class: "bar", style: "margin:8px 0" }, copy(at, "Copy address"), link(b.home, "Open Plugins"))),
        el("li", {}, "Choose OAuth and leave any client ID or secret empty. Accept the warning, press Create as a plugin, install it, and sign in with your Control Center password."),
        step("Send this to your dot, not in a regular chat.", T.dots.hello),
        step("Send your dot this, so this app can wake it when there is work.", T.dots.watch),
        el("li", {}, el("p", { class: "s" }, dot(b.listens ? "green" : ""), b.listens ? `Listening. It renews by itself before ${when(b.listens)}.` : "Not listening yet. Refresh this page after your dot says it subscribed.")), prove(b)),
        fold("dots-slow", el("h3", { class: "m" }, "If it can’t subscribe"), step("Refresh the plugin in ChatGPT, check that work.waiting is listed on its page, and send the message again. If it still can’t, send this. It looks for work every 3 hours, and uses part of your dot’s limit each time.", T.dots.work)),
        el("p", { class: "m s" }, "If the line above still says Not set up after step 3, the dot used the wrong plugin. Ask it to use Control Center Dots.")]; },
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
      if (b.id === "duet") { const h = S.hub; return b.tested ? ["green", "Ready"] : h.state === "listening" ? (h.tested ? ["green", "Ready"] : ["amber", "Listening, not tested"]) : h.state === "stopped" ? ["red", "Stopped listening"] : h.state ? ["red", "Can’t stay connected"] : has(b.id) ? ["amber", "Schedules only"] : ["", "Not set up"]; }
      return b.tested ? ["green", "Ready"] : b.linked ? ["amber", "Not tested"] : b.seen ? ["amber", "Connected, not tested"] : has(b.id) ? ["amber", "Schedules only"] : ["", "Not set up"];
    };
    const file = el("input", { type: "file", accept: "application/json,.json", hidden: true, onchange: act(async () => {
      const f = file.files[0]; file.value = "";
      if (!f) return;
      let d; try { d = JSON.parse(await f.text()); } catch { throw Error("That file isn’t a backup."); }
      const r = await api("restore", d); await load(); say(`Added ${n(r.jobs, "job")}, ${n(r.breaks, "problem")} and ${n(r.reports, "report")}. Jobs start switched off.`);
    }) });
    return [head("Settings", null, el("button", { class: "btn", onclick: act(async () => { await api("sign-out", {}); gate(); }) }, "Sign out")),
      box("bots", "Bots", "Every bot this app works with. Open one to connect or test it.",
        S.bots.map((b) => fold("bot-" + b.id, line(el("span", { class: "who-is" }, editFace(b.id, BOT, "", b.name), b.name), (([c, t]) => el("span", {}, dot(c), t))(status(b)), el("span", { class: "m s seen" }, b.seen && `Last connected ${when(b.seen)}`)),
          el("div", { class: "in" }, guide[b.id] ? guide[b.id](b) : [el("p", {}, `Add the connector to ${b.name}, or give it a key. Then ask it to call save_routines with bot “${b.id}” and every schedule it has.`), keyPart(b), el("button", { class: "btn", onclick: act(async () => { if (confirm(`Remove ${b.name}?`)) { await api("bot-remove", { id: b.id }); await load(); } }) }, `Remove ${b.name}`)]))),
        fold("add-bot", line("Add another bot"), form("bot-add", (f) => ({ name: val(f, "name"), home: val(f, "home") }), "Added", field("Name", { name: "name", required: true }), field("Web address, optional", { name: "home", type: "url", placeholder: "https://" }), el("div", { class: "bar" }, el("button", { class: "btn pri" }, "Add"))))),
      box("usage", "Usage", "What is left of each plan. Each bot reports its own when you ask.",
        line("Last read", usageAt() ? ago(usageAt()) : "Not yet", usageTap()),
        S.bots.filter((b) => S.usage.from[b.id] === b.id).map((b) => { const u = reading(b.id), who = S.bots.filter((x) => S.usage.from[x.id] === b.id).map((x) => x.name).join(" and "); return el("div", { class: "line use" }, el("span", { class: "lab" }, who), el("div", { class: "val lims" }, u?.meters.map((m) => el("div", { class: "lim" }, limit(m), m.resets && m.detail && el("span", { class: "s m" }, m.detail))), !u?.meters.length && el("span", { class: "m" }, u?.problem || "Not read yet"), u?.meters.length > 0 && (u.problem || Date.parse(usageAt()) - Date.parse(u.at) > 6e5) && el("p", { class: "s m" }, [u.problem, `Read ${ago(u.at)}`].filter(Boolean).join(". ")))); })),
      box("repo", "Repos", "Where your agents’ instructions and tasks live. They are only ever read.",
        S.repo && [line("Agents", S.repo), line("Queue", S.queueRepo || "In the agents repo"), line("Preferences", S.prefsRepo || "None"), line("GitHub token", "Saved, read-only"), line("Last read", when(S.scanned))],
        fold("repo-edit", line(S.repo ? "Change repos or token" : "Connect your repos"), form("repo", (f) => ({ repo: val(f, "repo"), queue: val(f, "queue"), prefs: val(f, "prefs"), token: val(f, "token") }), "Connected", field("Agents repo", { name: "repo", value: S.repo, placeholder: "owner/my-agents", required: true, autocapitalize: "off" }), field("Queue repo, if tasks have their own", { name: "queue", value: S.queueRepo, placeholder: "owner/my-queue", autocapitalize: "off" }), field("Preferences repo, if you keep one", { name: "prefs", value: S.prefsRepo, placeholder: "owner/my-preferences", autocapitalize: "off" }), field("GitHub token, read-only", { name: "token", type: "password", autocomplete: "off", placeholder: S.repo ? "Saved. Paste a new one to replace it." : "github_pat_…" }),
          el("p", { class: "m s" }, "On GitHub, choose Only select repositories, pick each repo above, then give Contents read-only access."), el("div", { class: "bar" }, el("button", { class: "btn pri" }, S.repo ? "Save" : "Connect"), link("https://github.com/settings/personal-access-tokens/new", "Make a token"))))),
      S.queueRepo && box("queues", "Queues", "Where each queue lives. One that lives here updates at once, and no two bots can take the same task.",
        S.homes.map((h) => line(h.name === "bot-to-bot" ? "Between bots" : h.name, `${h.here ? "Here" : "In the queue repo"} · ${h.open.toLocaleString()} open`, !h.here && el("button", { class: "btn", type: "button", onclick: act(async () => {
          if (!confirm(`Move ${h.name === "bot-to-bot" ? "the queue between bots" : h.name} here? Its open items come along. It can’t be moved back, so first make sure the instructions in your repos tell the bots to use the Control Center tools for it.`)) return;
          const { moved } = await api("queue-move", { name: h.name }); await load(); say(`Moved ${n(moved, "item")}`);
        }) }, "Move here"))),
        S.homes.some((h) => !h.here) && line("All of them", `${n(S.homes.filter((h) => !h.here).length, "queue")} still in the repo`, el("button", { class: "btn pri", type: "button", onclick: act(async () => {
          if (!confirm(`Move ${S.homes.filter((h) => !h.here).map((h) => h.name).join(", ")} here? Their open items and your unsent answers come along. This can’t be undone.`)) return;
          const { moved, waiting } = await api("queue-move", { name: "*" }); await load(); say(waiting.length ? `Moved ${n(moved, "item")}. A bot is busy with ${waiting.join(", ")}, so try again in a few minutes.` : `Moved ${n(moved, "item")}`);
        }) }, "Move all")),
        line("Archive", S.archived ? `Last saved to GitHub ${when(S.archived)}` : S.archiveKey ? "Waiting for its first daily run" : "Needs a key, so finished work can be saved to GitHub", el("button", { class: "btn", type: "button", onclick: act(async () => {
          if (S.archiveKey && !confirm("Make a new key? The old one stops working.")) return;
          const { key } = await api("key", { id: "archive" }); await navigator.clipboard.writeText(key); await load();
        }, "Copied. Paste it on GitHub as CONTROL_CENTER_KEY") }, S.archiveKey ? "New key" : "Copy key"))),
      box("onedrive", "OneDrive", `For bots with no OneDrive link of their own. Now: ${S.onedrive.bots.join(", ")}.`,
        line("Status", el("span", {}, dot(S.onedrive.on ? "green" : S.onedrive.lost ? "red" : ""), S.onedrive.on ? `Connected${S.onedrive.who && ` as ${S.onedrive.who}`}` : S.onedrive.lost || "Not connected"), S.onedrive.on && el("button", { class: "btn", type: "button", onclick: act(async () => { if (confirm("Disconnect OneDrive? Other apps that use the same Entra app keep working.")) { await api("onedrive-drop", {}); await load(); } }) }, "Disconnect")),
        line("Can do", "Find, read, add, change, move and rename anything in your OneDrive. It can’t delete, or open files that hold keys"),
        fold("onedrive-setup", line(S.onedrive.on ? "Connect again" : "Connect"), el("form", { class: "in", onsubmit: (e) => { const f = e.currentTarget; act(async () => { const { url } = await api("onedrive", { id: val(f, "id"), secret: val(f, "secret") }); location.href = url; })(e); } },
          el("ol", { class: "steps" },
            el("li", {}, "In Entra, open App registrations and the app you already use for OneDrive. Under Authentication, add this redirect address on the Web platform.", el("pre", { style: "margin:8px 0" }, `${location.origin}/onedrive/callback`), el("div", { class: "bar", style: "margin:8px 0" }, copy(`${location.origin}/onedrive/callback`, "Copy address"), link("https://entra.microsoft.com/#view/Microsoft_AAD_RegisteredApps/ApplicationsListBlade", "Open Entra"))),
            el("li", {}, "Under API permissions, check that Microsoft Graph has the delegated permissions Files.ReadWrite and offline_access."),
            el("li", {}, "Under Certificates & secrets, make a new client secret for Control Center and copy its Value. Leave the other secrets alone."),
            el("li", {}, "Paste both here, then sign in with the Microsoft account that owns your files.")),
          field("Application (client) ID", { name: "id", value: S.onedrive.id, required: true, autocomplete: "off", autocapitalize: "off" }), field("Client secret, the Value", { name: "secret", type: "password", autocomplete: "off", placeholder: S.onedrive.id ? "Saved. Paste a new one to replace it." : "" }), el("div", { class: "bar" }, el("button", { class: "btn pri" }, "Connect OneDrive"))))),
      S.prefsRepo && box("prefs", "Preferences", "What every bot follows. New ones wait for you in the queue.",
        S.prefs.rules.length ? S.prefs.rules.map((x) => fold("rule-" + x.name, line(x.title), el("div", { class: "in" }, md(x.text)))) : line("Nothing permanent yet"),
        lazy("pref-log", line("Everything logged", n(S.prefs.entries.length, "entry").replace("entrys", "entries")), () => el("div", {}, S.prefs.entries.map(prefRow)))),
      box("connector", "Connector", "One address for every bot. They use it to collect work and report back.",
        line("Address", mcp, copy(mcp, "Copy address")), line("Sign-in", "Your Control Center password, or a key for bots that need one"), line("Last used", S.bridged ? when(S.bridged) : "Never", link("https://claude.ai/customize/connectors", "Open in Claude"))),
      box("alerts", "Notifications", "", phonePart(), Object.entries(A).map(([k, t]) => el("div", { class: "line flip" }, el("span", {}, t), el("button", { class: "sw", role: "switch", "aria-checked": String(S.alerts[k]), "aria-label": t, onclick: act(async () => { await api("alert", { kind: k, on: !S.alerts[k] }); await load(); }) })))),
      box("backup", "Backup", "Your jobs, problems, reports and run history, without keys or tokens.",
        line("Download", "Save a copy to this device", el("a", { class: "btn", href: "/api/backup", download: "" }, "Download")), line("Restore", "Adds what is missing. Never replaces what is here", el("button", { class: "btn", onclick: () => file.click() }, "Restore")), file),
      box("look", "Appearance", "", look()),
    ];
  },
};

/** Auto, light or dark, on this device. Tap one, or slide across them. The change shows at once. */
function look() {
  const all = ["auto", "light", "dark"], pick = (id) => { if (id === theme.now()) return; theme.set(id); show(); };
  const bar = el("div", { class: "seg", role: "group", "aria-label": "Appearance",
    onpointermove: (e) => { if (!e.buttons) return; const r = bar.getBoundingClientRect(); pick(all[Math.max(0, Math.min(2, Math.floor((e.clientX - r.left) / r.width * 3)))]); } },
    all.map((id) => el("button", { type: "button", onclick: () => pick(id) }, id[0].toUpperCase() + id.slice(1))));
  const show = () => { bar.style.setProperty("--at", all.indexOf(theme.now())); [...bar.children].forEach((b, i) => b.setAttribute("aria-pressed", String(all[i] === theme.now()))); };
  show();
  return el("div", { class: "line flip" }, el("span", {}, "This device", el("span", { class: "m s", style: "display:block" }, "Auto follows your device")), bar);
}
/** Notifications on this device: one switch, or the reason there isn't one. */
function phonePart() {
  const row = (v, sub) => el("div", { class: "line flip" }, el("span", {}, "This device", sub && el("span", { class: "m s", style: "display:block" }, sub)), v);
  if (iphone && !installed) return row(null, "First add this app to your Home Screen: tap Share, then Add to Home Screen. Open it from there and come back to this page.");
  if (!("PushManager" in window) || !("serviceWorker" in navigator)) return row(null, "This browser can’t show notifications.");
  let sub = null;
  const sw = el("button", { class: "sw", role: "switch", "aria-checked": "false", "aria-label": "Notifications on this device", disabled: true, onclick: act(async () => {
    if (sub) { await api("phone-remove", { endpoint: sub.endpoint }); await sub.unsubscribe(); await load(); return say("Off for this device"); }
    if ((await Notification.requestPermission()) !== "granted") throw Error("Notifications are blocked. Allow them for this site in your device’s settings.");
    const { key } = await api("push-key"), raw = Uint8Array.from(atob(key.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
    const s = await (await navigator.serviceWorker.ready).pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: raw });
    await api("phone-add", { endpoint: s.endpoint }); await load(); say("You’ll get a test notification now");
  }) });
  navigator.serviceWorker.ready.then((r) => r.pushManager.getSubscription()).then((x) => { sub = x; sw.setAttribute("aria-checked", String(!!x)); sw.disabled = false; });
  return row(sw);
}

// Shell
function go(to) {
  // Older addresses, from before these pages were renamed or joined.
  if (to === "chat") { talk.open = true; talk.low = true; }
  to = { agents: "schedules", workflows: "schedules", preferences: "overview", queue: "overview", board: "overview", chat: "overview" }[to] ?? to;
  const view = V[to] ? to : "overview";
  clearTimeout(poll);
  $nav.hidden = false;
  // A map keeps its place when the page redraws itself.
  const was = new Map([...document.querySelectorAll(".flow,.pipe")].map((e) => [e.parentElement.id || e.className, e.scrollLeft]));
  $main.replaceChildren(...V[view]().flat(3).filter(Boolean));
  document.querySelectorAll(".flow,.pipe").forEach((e) => (e.scrollLeft = was.get(e.parentElement.id || e.className) ?? 0));
  $nav.querySelectorAll("[data-v]").forEach((b) => (b.dataset.v === view ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current")));
  history.replaceState(null, "", "#" + view);
  const busy = (x) => x && ["queued", "started"].includes(x.status) && Date.now() - Date.parse(x.at) < 36e5;
  drawTalk();
  $("sheet")?.redraw?.();
  // While something is running, keep the page fresh, but never while you are typing.
  if (S.usage.asking.length || S.jobRuns.some((r) => r.status === "started" && busy(r)) || S.pending.some(busy) || S.changes.some((c) => c.action !== "usage" && busy(c)) || S.asks.some(busy) || S.chat.some((m) => m.to.some(busy)) || busy(S.hub.test) || (view === "settings" && open.has("bot-duet") && S.hub.state !== "listening")) poll = setTimeout(function tick() { if (document.hidden || document.activeElement?.matches("input,textarea:not(#say),select") || document.querySelector(".form")?.offsetParent || document.querySelector(".once") || [...document.querySelectorAll("main form textarea:not(#say),main form input")].some((t) => t.value !== t.defaultValue)) poll = setTimeout(tick, 8000); else load(); }, 8000);
}
function gate(setPassword) {
  clearTimeout(poll); S = null; $nav.hidden = true; drawTalk();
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
/** The map is drawn to the width of the screen, so turning the phone draws it again. */
let wide = innerWidth;
addEventListener("resize", () => { if (innerWidth !== wide) { wide = innerWidth; if (S && ["#schedules", "#overview"].includes(location.hash)) go(location.hash.slice(1)); } });
let left = 0;
/** True while you are in the middle of something that redrawing the page would interrupt. */
const midway = () => document.activeElement?.matches("input,textarea:not(#say),select");
/** Reads your repos again by itself when you open the app or come back to it, so there is no button for it. A problem shows under Breaks. */
async function freshen(after) {
  if (!S?.repo || Date.now() - Date.parse(S.scanned || 0) < after) return;
  try { await api("refresh", {}); } catch { /* the app records why */ }
  if (S && !document.hidden && !midway()) await load();
}
document.addEventListener("visibilitychange", () => { if (document.hidden) left = Date.now(); else if (S && Date.now() - left > 60_000 && !midway()) load().then(() => freshen(3e5)); });
if ("serviceWorker" in navigator) { navigator.serviceWorker.register("/sw.js"); navigator.serviceWorker.addEventListener("message", (e) => load().then(() => S && go(e.data))); }
load().then(() => freshen(6e4));
