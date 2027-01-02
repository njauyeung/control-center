import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { after, before, test } from "node:test";
import { Response as MfResponse } from "miniflare";
import { Subscribers } from "../src/events.ts";
import { connect, PASSWORD, start } from "./local.ts";

const SECRET = `whsec_${Buffer.alloc(32, 7).toString("base64")}`, NEXT = `whsec_${Buffer.alloc(32, 9).toString("base64")}`, HOOK = "https://hooks.openai.com/mcp/abc";
let app: Awaited<ReturnType<typeof start>>, key = "", gpt = "", answer: (b: any) => any = (b) => MfResponse.json({ challenge: b.challenge });
const posts: { body: any; raw: string; headers: Record<string, string>; url: string }[] = [];
const ok = async (path: string, body: object) => { const r = await app.call(path, body); assert.equal(r.status, 200, r.body.error); return r.body; };
/** One raw call, the way ChatGPT makes it in either protocol. */
async function rpc(method: string, params: object = {}, at = "/mcp/dots", modern = false, token = key) {
  const meta = { _meta: { "io.modelcontextprotocol/protocolVersion": "2026-07-28", "io.modelcontextprotocol/clientInfo": { name: "openai-mcp", version: "1" }, "io.modelcontextprotocol/clientCapabilities": {} } };
  const r = await fetch(app.url + at, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json, text/event-stream", "MCP-Protocol-Version": modern ? "2026-07-28" : "2025-03-26", ...(modern && { "Mcp-Method": method }) }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params: { ...params, ...(modern && meta) } }) });
  const t = await r.text();
  return JSON.parse(t.startsWith("{") ? t : t.match(/^data: (.*)$/m)![1]);
}
const sub = (x: object = {}, modern = false) => rpc("events/subscribe", { name: "work.waiting", arguments: {}, delivery: { mode: "webhook", url: HOOK, secret: SECRET }, cursor: null, ...x }, "/mcp/dots", modern);
const collect = async () => JSON.parse((await rpc("tools/call", { name: "get_work", arguments: { bot: "dots" } })).result.content[0].text);
const rings = () => posts.filter((p) => p.body.name === "work.waiting");
const signed = (p: (typeof posts)[number], secret: string) => p.headers["webhook-signature"].split(" ").includes(`v1,${createHmac("sha256", Buffer.from(secret.slice(6), "base64")).update(`${p.headers["webhook-id"]}.${p.headers["webhook-timestamp"]}.${p.raw}`).digest("base64")}`);
/** A new sign-up in place of the old one, because each has its own hourly limit. */
let at = HOOK, n = 0;
const fresh = async () => { await rpc("events/unsubscribe", { name: "work.waiting", arguments: {}, delivery: { mode: "webhook", url: at } }); at = `${HOOK}${++n}`; assert.ok((await sub({ delivery: { mode: "webhook", url: at, secret: SECRET } })).result.id); posts.length = 0; };
const listens = async () => (await app.call("state")).body.bots.find((b: any) => b.id === "dots").listens;

before(async () => {
  app = await start(Buffer.alloc(0), PASSWORD, 0, (r, body) => {
    if (!r.url.startsWith("https://hooks.openai.com/")) return;
    const b = JSON.parse(body); posts.push({ body: b, raw: body, headers: Object.fromEntries(r.headers), url: r.url });
    return answer(b);
  });
  await ok("sign-in", { password: PASSWORD });
  key = gpt = await connect(app.url, PASSWORD, "https://chatgpt.com/connector/oauth/x");
});
after(async () => { await app?.mf.dispose(); });

test("only Dots is offered events, in both protocols", async () => {
  const hello = { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "openai-mcp", version: "1" } };
  assert.deepEqual((await rpc("initialize", hello)).result.capabilities.events, {});
  assert.deepEqual((await rpc("server/discover", {}, "/mcp/dots", true)).result.capabilities.events, {});
  assert.equal((await rpc("initialize", hello, "/mcp", false, gpt)).result.capabilities.events, undefined);
  assert.equal((await rpc("events/list", {}, "/mcp", false, gpt)).error.code, -32601);
  for (const modern of [false, true]) assert.deepEqual((await rpc("events/list", {}, "/mcp/dots", modern)).result.events.map((e: any) => [e.name, e.delivery]), [["work.waiting", ["webhook"]]]);
});

test("an address has to be public and prove itself", async () => {
  const at = (url: string, secret = SECRET) => sub({ delivery: { mode: "webhook", url, secret } });
  for (const u of ["http://hooks.openai.com/a", "https://127.0.0.1/a", "https://[::1]/a", "https://localhost/a", "https://db.internal/a", "https://a:b@hooks.openai.com/a", "nonsense"]) assert.equal((await at(u)).error.code, -32015, u);
  assert.equal((await at(HOOK, "whsec_c2hvcnQ=")).error.code, -32602);
  assert.equal((await sub({ name: "other" })).error.code, -32602);
  assert.equal(posts.length, 0);
  const good = answer;
  for (const bad of [() => MfResponse.json({ challenge: "guess" }), () => new MfResponse("", { status: 500 }), () => new MfResponse("", { status: 302, headers: { Location: HOOK } })]) { answer = bad; const r = await sub(); assert.deepEqual([r.error.code, r.error.data.reason], [-32015, "challenge_failed"]); }
  answer = good;
  assert.equal(await listens(), "");
});

test("signing up twice is one sign-up, and renewing keeps it", async () => {
  posts.length = 0;
  const a = (await sub()).result, b = (await sub({ ttlMs: null }, true)).result;
  assert.deepEqual([a.id, a.cursor, a.truncated, posts.length, posts[0].body.type, signed(posts[0], SECRET), posts[0].headers["x-mcp-subscription-id"]], [b.id, null, false, 1, "verification", true, a.id]);
  assert.ok(Date.parse(b.refreshBefore) > Date.parse(a.refreshBefore));
  assert.ok(await listens());
});

test("work rings once, signed, until it is collected", async () => {
  posts.length = 0;
  await ok("runner-test", { bot: "dots" });
  await ok("say", { text: "Hello", to: ["dots"] });
  const [r] = rings();
  assert.deepEqual([rings().length, r.body.data, r.body.cursor, r.body.eventId === r.headers["webhook-id"], signed(r, SECRET), Object.keys(r.body).sort()], [1, { pending: 1 }, null, true, true, ["cursor", "data", "eventId", "name", "timestamp"]]);
  const w = await collect();
  assert.deepEqual([w.jobs.length, w.decisions.length], [1, 1]);
  await ok("say", { text: "Again", to: ["dots"] });
  assert.equal(rings().length, 2);
  assert.notEqual(rings()[1].body.eventId, r.body.eventId);
  await collect();
});

test("a new secret is proven again, and both sign for a while", async () => {
  await fresh();
  assert.ok((await sub({ delivery: { mode: "webhook", url: at, secret: NEXT } })).result.id);
  assert.equal(posts[0].body.type, "verification");
  await ok("say", { text: "One", to: ["dots"] });
  assert.ok(signed(rings()[0], NEXT) && signed(rings()[0], SECRET));
  await collect();
  await ok("say", { text: "Two", to: ["dots"] });
  await collect();
  await ok("say", { text: "Three, in the same hour", to: ["dots"] });
  assert.equal(rings().length, 2); // held for later, and still there to collect
  assert.equal((await collect()).decisions.length, 1);
});

test("a wake-up that fails keeps the work, and a dead address is forgotten", async () => {
  await fresh();
  const good = answer;
  answer = () => new MfResponse("", { status: 503 });
  assert.equal((await ok("say", { text: "Lost", to: ["dots"] })).sent, 0);
  assert.equal((await collect()).decisions.length, 1);
  answer = () => new MfResponse("", { status: 410 });
  await ok("say", { text: "Gone", to: ["dots"] });
  assert.equal(await listens(), "");
  answer = good;
  posts.length = 0;
  await ok("say", { text: "Nobody listens", to: ["dots"] }); // it waits for the next time Dots asks
  assert.deepEqual([posts.length, (await collect()).decisions.length], [0, 2]);
});

test("unsubscribing stops it, and the secret stays out of the page and the backup", async () => {
  await sub();
  for (const path of ["state", "backup"]) assert.ok(!JSON.stringify((await app.call(path)).body).includes(SECRET.slice(6)), path);
  const off = () => rpc("events/unsubscribe", { name: "work.waiting", arguments: {}, delivery: { mode: "webhook", url: HOOK } });
  assert.ok((await off()).result && (await off()).result);
  assert.equal(await listens(), "");
});

/** The sign-ups on a database in memory, with a stand-in for the address and a clock that can be moved on. */
async function ears() {
  const db = new DatabaseSync(":memory:"), sql = (q: string, ...a: unknown[]) => { if (/^\s*(create|alter)/i.test(q)) { db.exec(q); return []; } return db.prepare(q).all(...(a as any[])) as any[]; };
  const real = [globalThis.fetch, Date.now] as const, ids: string[] = []; let skip = 0, status = 200;
  Date.now = () => real[1]() + skip;
  globalThis.fetch = (async (_: string, i: any) => { const b = JSON.parse(i.body); if (b.eventId) ids.push(b.eventId); return Response.json({ challenge: b.challenge }, { status }); }) as any;
  const e = new Subscribers(sql);
  assert.ok(!("error" in await e.add("dots", { name: "work.waiting", args: {}, url: HOOK, mode: "webhook", secret: SECRET })));
  return { e, ids, later: (min: number) => { skip += min * 60_000; }, answer: (s: number) => { status = s; }, done: () => { [globalThis.fetch, Date.now] = real; } };
}

test("no more than two wake-ups an hour, and the third goes out when the hour allows it", async () => {
  const { e, ids, later, done } = await ears();
  try {
    for (const min of [0, 5]) { later(min); await e.ring("dots", 1, 2); e.collected("dots"); }
    assert.deepEqual([ids.length, e.free("dots", 2) > 0], [2, true]);
    await e.ring("dots", 1, 2);
    assert.equal(ids.length, 2);
    const wait = e.free("dots", 2) - Date.now();
    assert.ok(wait > 55 * 60_000 && wait <= 56 * 60_000, String(wait));
    later(57);
    assert.equal(e.free("dots", 2), 0);
    await e.ring("dots", 1, 2);
    assert.equal(ids.length, 3);
  } finally { done(); }
});

test("a wake-up nobody acts on is repeated twice at most, and one that failed keeps its id", async () => {
  const { e, ids, later, answer, done } = await ears();
  try {
    answer(503);
    assert.equal(await e.ring("dots", 1, 2), false);
    later(70); answer(200);
    for (let n = 0; n < 5; n++) { await e.ring("dots", 1, 2); await e.ring("dots", 1, 2); later(70); }
    assert.deepEqual([ids.length, new Set(ids).size], [3, 2]);
    e.collected("dots");
    await e.ring("dots", 1, 2);
    assert.equal(ids.length, 4);
    later(31 * 24 * 60);
    assert.deepEqual([e.until("dots"), e.expire(), e.expire()], ["", ["dots"], []]);
  } finally { done(); }
});
