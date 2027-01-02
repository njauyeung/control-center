import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { PASSWORD, start } from "./local.ts";

let app: Awaited<ReturnType<typeof start>>, muse: Client, scout: Client;
const ok = async (path: string, body: object) => { const r = await app.call(path, body); assert.equal(r.status, 200, r.body.error); return r.body; };
const state = async () => (await app.call("state")).body;
const join = async (key: string) => { const c = new Client({ name: "t", version: "1" }); await c.connect(new StreamableHTTPClientTransport(new URL(`${app.url}/mcp`), { requestInit: { headers: { Authorization: `Bearer ${key}` } } })); return c; };
const raw = async (c: Client, name: string, args: object) => ((await c.callTool({ name, arguments: args as any })).content as any[]);
const use = async (c: Client, name: string, args: object) => { const t = (await raw(c, name, args))[0].text; try { return JSON.parse(t); } catch { return t; } };
const put = async (name: string, data: Uint8Array | string, type = "text/plain", signedIn = true) => { const r = await fetch(`${app.url}/api/file`, { method: "POST", headers: { Origin: app.url, "Content-Type": type, "X-File-Name": encodeURIComponent(name), ...(signedIn && { Cookie: app.cookie() }) }, body: data as any }); return { status: r.status, body: (await r.json()) as any }; };
const daily = { days: [0, 1, 2, 3, 4, 5, 6], time: "06:30", tz: "America/Toronto" };

before(async () => {
  app = await start(Buffer.alloc(0));
  await ok("sign-in", { password: PASSWORD });
  muse = await join((await ok("key", { id: "muse" })).key);
  await ok("bot-add", { name: "Scout", home: "" }); scout = await join((await ok("key", { id: "scout" })).key);
  for (const [id, c] of [["muse", muse], ["scout", scout]] as const) { await ok("runner-test", { bot: id }); await use(c, "log_run", { agent: (await use(c, "get_work", { bot: id })).jobs[0].id, status: "ok", summary: "x" }); }
});
after(async () => { for (const c of [muse, scout]) await c?.close(); await app?.mf.dispose(); });

test("a file goes with a message, and only the bot it was sent to can open it", async () => {
  assert.equal((await put("a.txt", "x", "text/plain", false)).status, 401);
  assert.match((await put("big.bin", new Uint8Array(5 * 1024 * 1024 + 1))).body.error, /5 MB/);
  assert.match((await put("none.txt", "")).body.error, /empty/);
  const big = new Uint8Array(5 * 1024 * 1024).map((_, i) => i % 251), a = (await put("Notes é.txt", "Hello there")).body, b = (await put("full.pdf", big, "application/pdf")).body, pic = (await put("dot.png", new Uint8Array([137, 80, 78, 71]), "image/png")).body;
  assert.equal(a.name, "Notes é.txt");
  await ok("say", { text: "", to: ["muse"], files: [a.id, b.id, pic.id] });
  const m = (await state()).chat.at(-1); assert.deepEqual([m.body, m.files.map((f: any) => f.name)], ["See what I attached.", ["Notes é.txt", "full.pdf", "dot.png"]]);
  const d = (await use(muse, "get_work", { bot: "muse" })).decisions[0];
  assert.match(d.files, /3 files[\s\S]*Notes é\.txt, id /);
  assert.match(await use(scout, "get_file", { id: a.id }), /no file with that id for you/);
  const got = await use(muse, "get_file", { id: a.id }); assert.equal(got.text, "Hello there");
  const pdf = await use(muse, "get_file", { id: b.id }); assert.equal(pdf.text, undefined);
  const r = await fetch(pdf.link), back = new Uint8Array(await r.arrayBuffer());
  assert.deepEqual([r.status, r.headers.get("content-disposition")!.startsWith("attachment"), Buffer.compare(back, big)], [200, true, 0]);
  assert.equal((await fetch(pdf.link.replace(/files\/\w{8}/, "files/00000000"))).status, 404);
  const seen = await raw(muse, "get_file", { id: pic.id }); assert.deepEqual([seen[1].type, seen[1].mimeType, Buffer.from(seen[1].data, "base64").length], ["image", "image/png", 4]);
  const own = await fetch(`${app.url}/api/file?id=${a.id}`, { headers: { Cookie: app.cookie() } }); assert.equal(await own.text(), "Hello there");
  assert.equal((await fetch(`${app.url}/api/file?id=${a.id}`)).status, 401);
});

test("a schedule keeps its files for every run, up to four, until they are changed", async () => {
  const ids = []; for (const n of [1, 2, 3, 4, 5]) ids.push((await put(`f${n}.csv`, `n\n${n}`, "text/csv")).body.id);
  const { id } = await ok("task-add", { bot: "muse", name: "With files", instructions: "Read them", when: daily, files: ids });
  const names = async () => (await state()).jobs.find((j: any) => j.id === id).files.map((f: any) => f.name);
  assert.deepEqual(await names(), ["f1.csv", "f2.csv", "f3.csv", "f4.csv"]);
  for (let i = 0; i < 2; i++) {
    await ok("job-run", { id }); const j = (await use(muse, "get_work", { bot: "muse" })).jobs[0];
    assert.match(j.context, /4 files[\s\S]*f1\.csv/); assert.equal((await use(muse, "get_file", { id: ids[0] })).text, "n\n1");
    await use(muse, "log_run", { agent: j.id, status: "ok", summary: "Done" });
  }
  await ok("job-save", { id, name: "Renamed" }); assert.equal((await names()).length, 4);
  await ok("job-save", { id, files: [ids[1], ids[4]] }); assert.deepEqual(await names(), ["f2.csv", "f5.csv"]);
  assert.match(await use(muse, "get_file", { id: ids[0] }), /no file/);
  await ok("job-remove", { id }); assert.equal((await fetch(`${app.url}/api/file?id=${ids[1]}`, { headers: { Cookie: app.cookie() } })).status, 404);
});

test("a task that could not start keeps its files for another try", async () => {
  const f = (await put("again.txt", "again")).body;
  assert.match((await app.call("task-add", { bot: "chatgpt", name: "No", instructions: "x", files: [f.id] })).body.error, /ChatGPT/);
  const { id } = await ok("task-add", { bot: "muse", name: "Yes", instructions: "x", files: [f.id] });
  assert.deepEqual((await state()).jobs.find((j: any) => j.id === id).files.map((x: any) => x.name), ["again.txt"]);
});

test("the half-hourly refresh runs the clean-up, and leaves a file that was only just sent", async () => {
  const f = (await put("fresh.txt", "fresh")).body;
  await ok("say", { text: "Look", to: ["muse"], files: [f.id] });
  await (await (app.mf as any).getWorker()).scheduled({ cron: "*/30 * * * *" });
  assert.equal((await use(muse, "get_file", { id: f.id })).text, "fresh");
});
