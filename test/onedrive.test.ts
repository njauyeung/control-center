import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { Response as R } from "miniflare";
import { connect, PASSWORD, start } from "./local.ts";

const ID = "11111111-2222-3333-4444-555555555555", SECRET = "made~up~secret";
type F = { id: string; name: string; up: string; eTag: string; data?: Buffer };
let app: Awaited<ReturnType<typeof start>>, gpt: Client, claude: Client, files: F[] = [], n = 0, refresh = "r0", live = "", ended = false, badDownload = false;
const add = (up: string, name: string, data?: Buffer | string) => { const f: F = { id: `X!${++n}`, name, up, eTag: `"{e${n}},1"`, data: data === undefined ? undefined : Buffer.from(data) }; files.push(f); return f; };
const show = (f: F) => ({ id: f.id, name: f.name, eTag: f.eTag, webUrl: "https://onedrive.live.com/x", parentReference: { path: `/drive/root:${f.up && `/${encodeURI(f.up)}`}` }, ...(f.data ? { file: {}, size: f.data.length } : { folder: { childCount: 0 } }) });
const fail = (status: number, code: string) => R.json({ error: { code } }, { status });

/** A small stand-in for Microsoft's sign-in and its file service. */
function microsoft(r: any, body: string) {
  const u = new URL(r.url);
  if (u.host === "login.microsoftonline.com") {
    const b = new URLSearchParams(body);
    if (b.get("client_secret") !== SECRET) return R.json({ error: "invalid_client", error_description: "AADSTS7000215" }, { status: 401 });
    if (ended || (b.get("grant_type") === "refresh_token" ? b.get("refresh_token") !== refresh : b.get("code") !== "good" || !b.get("code_verifier"))) return R.json({ error: "invalid_grant" }, { status: 400 });
    return R.json({ access_token: live = `a${++n}`, refresh_token: refresh = `r${n}`, expires_in: 3600 });
  }
  if (u.host === "files.test") { badDownload ||= r.headers.has("authorization"); return new R(files.find((f) => f.id === u.searchParams.get("id"))!.data); }
  if (u.host !== "graph.microsoft.com") return;
  if (r.headers.get("authorization") !== `Bearer ${live}`) return fail(401, "InvalidAuthenticationToken");
  const path = decodeURIComponent(u.pathname).replace("/v1.0/me/drive", "");
  if (!path) return R.json({ driveType: "personal", owner: { user: { displayName: "Sam" } } });
  const m = path.match(/^\/items\/([^/]+)(?:\/(.*))?$/) ?? path.match(/^\/root(?::\/([^:]*):?)?(?:\/(.*))?$/)!, byId = path.startsWith("/items/"), ref = m[1] ?? "", op = m[2] ?? "";
  const f = byId ? files.find((x) => x.id === ref) : files.find((x) => [x.up, x.name].filter(Boolean).join("/") === ref), root = !byId && !ref;
  if (r.method === "PUT") {
    if (f && r.headers.get("if-match") ? r.headers.get("if-match") !== f!.eTag : f) return fail(f && r.headers.get("if-match") ? 412 : 409, "nameAlreadyExists");
    const g = f ?? add(ref.split("/").slice(0, -1).join("/"), ref.split("/").at(-1)!, "");
    g.data = Buffer.from(body); g.eTag = `"{e${++n}},2"`;
    return R.json(show(g));
  }
  if (!f && !root) return fail(404, "itemNotFound");
  if (op === "children" && r.method === "POST") { const { name } = JSON.parse(body); return files.some((x) => x.up === ref && x.name === name) ? fail(409, "nameAlreadyExists") : R.json(show(add(ref, name))); }
  if (op === "children") {
    const all = files.filter((x) => x.up === ref), from = Number(u.searchParams.get("$skiptoken") ?? 0);
    return R.json({ value: all.slice(from, from + 3).map(show), ...(all.length > from + 3 && { "@odata.nextLink": `https://graph.microsoft.com/v1.0/x?$skiptoken=${from + 3}` }) });
  }
  if (op.startsWith("search")) return R.json({ value: files.filter((x) => x.name.includes(op.match(/q='(.*)'/)![1].replace(/''/g, "'"))).map(show) });
  if (op === "content") return new R(null, { status: 302, headers: { Location: `https://files.test/?id=${encodeURIComponent(f!.id)}` } });
  if (r.method === "PATCH") { const b = JSON.parse(body), p = files.find((x) => x.id === b.parentReference?.id); if (p) f!.up = [p.up, p.name].filter(Boolean).join("/"); if (b.name) f!.name = b.name; return R.json(show(f!)); }
  return R.json(root ? { id: "root", name: "root", eTag: "x", folder: {} } : show(f!));
}
const join_ = async (key: string) => { const c = new Client({ name: "t", version: "1" }); await c.connect(new StreamableHTTPClientTransport(new URL(`${app.url}/mcp`), { requestInit: { headers: { Authorization: `Bearer ${key}` } } })); return c; };
const use = async (name: string, args: object = {}): Promise<any> => { const t = ((await gpt.callTool({ name: `onedrive_${name}`, arguments: args as any })).content as any)[0].text as string; try { return JSON.parse(t); } catch { return t; } };
const drive = async () => (await app.call("state")).body.onedrive;
const back = (q: Record<string, string>) => fetch(`${app.url}/onedrive/callback?${new URLSearchParams(q)}`);
const begin = async () => new URL((await app.call("onedrive", { id: ID, secret: SECRET })).body.url);

before(async () => {
  app = await start(Buffer.from(""), PASSWORD, 0, microsoft);
  await app.call("sign-in", { password: PASSWORD });
  gpt = await join_(await connect(app.url, PASSWORD, "https://chatgpt.com/connector/oauth/x"));
  claude = await join_(await connect(app.url, PASSWORD));
  add("", "Work"); add("Work", "3. Career"); add("Work/3. Career", "plan.md", "Café plan"); add("Work/3. Career", ".env", "KEY=1"); add("Work/3. Career", "cv.pdf", "%PDF"); add("Work/3. Career", "it's 50% #1.md", "odd");
});
after(async () => { await gpt?.close(); await claude?.close(); await app.mf.dispose(); });

test("only bots that need OneDrive see it, and it says when it isn't connected", async () => {
  assert.equal((await gpt.listTools()).tools.filter((t) => t.name.startsWith("onedrive_")).length, 6);
  assert.ok(!(await claude.listTools()).tools.some((t) => t.name.startsWith("onedrive_")));
  assert.match(await use("list"), /isn't connected/);
});

test("the owner connects it once, and the sign-in can't be forged or reused", async () => {
  assert.match((await app.call("onedrive", { id: "nope", secret: SECRET })).body.error, /Application/);
  assert.match((await app.call("onedrive", { id: ID, secret: ID })).body.error, /Value/);
  const u = await begin(), q = u.searchParams;
  assert.deepEqual([u.pathname, q.get("redirect_uri"), q.get("code_challenge_method")], ["/consumers/oauth2/v2.0/authorize", `${app.url}/onedrive/callback`, "S256"]);
  assert.ok(!u.href.includes(SECRET));
  assert.equal((await back({ state: "guess", code: "good" })).status, 400);
  assert.equal((await back({ state: q.get("state")!, code: "good" })).status, 200);
  assert.equal((await back({ state: q.get("state")!, code: "good" })).status, 400);
  const s = JSON.stringify((await app.call("state")).body) + JSON.stringify((await app.call("backup")).body);
  assert.ok(!s.includes(SECRET) && !s.includes(refresh) && !s.includes(`"${live}"`));
  assert.deepEqual([(await drive()).on, (await drive()).who], [true, "Sam"]);
  const bad = await back({ state: (await begin()).searchParams.get("state")!, error: "x", error_description: "<script>" }), html = await bad.text();
  assert.ok(bad.status === 400 && !html.includes("<script>"));
  assert.equal((await drive()).on, true, "a failed sign-in leaves the working one alone");
});

test("lists in pages, searches and reads", async () => {
  const one = await use("list", { folder: "Work/3. Career" }), two = await use("list", { folder: "/Work/3. Career/", next: one.next });
  assert.deepEqual([one.items.length, two.items.length, two.next, one.items[0].path], [3, 1, undefined, "Work/3. Career/plan.md"]);
  const hit = (await use("search", { query: "it's" })).items[0];
  assert.equal(hit.path, "Work/3. Career/it's 50% #1.md");
  assert.equal((await use("read", { file: hit.id })).text, "odd");
  assert.equal((await use("read", { file: hit.path })).text, "odd");
  assert.equal((await use("read", { file: "Work/3. Career/plan.md" })).text, "Café plan");
  assert.match((await use("read", { file: "Work/3. Career/cv.pdf" })).note, /can't be read/);
  assert.match(await use("read", { file: "Work/none.md" }), /nothing there/);
  assert.match(await use("list", { folder: "Work/../x" }), /isn't a path/);
  assert.ok(!badDownload, "the sign-in is never sent to the download address");
});

test("saving never overwrites by accident, and nothing is deleted", async () => {
  const path = "Work/3. Career/new.md", a = await use("write", { path, text: "one" });
  assert.match(await use("write", { path, text: "two" }), /already there/);
  const b = await use("write", { path, text: "two", version: a.version });
  assert.match(await use("write", { path, text: "three", version: a.version }), /changed after you read it/);
  assert.equal((await use("read", { file: path })).text, "two");
  assert.ok(b.version !== a.version);
  assert.match(await use("write", { path: "Work/a.docx", text: "x" }), /Only text files/);
  assert.equal((await use("make_folder", { path: "Work/Notes" })).path, "Work/Notes");
  assert.equal((await use("move", { file: path, to: "Work/Notes", name: "b.md" })).path, "Work/Notes/b.md");
  assert.match(await use("move", { file: "Work/Notes/b.md", to: "Work/Typo" }), /nothing there/);
  assert.equal((await use("move", { file: "Work/Notes/b.md", to: "_to_delete" })).path, "_to_delete/b.md");
});

test("files that hold keys are out of reach, by path or id", async () => {
  const file = "Work/3. Career/.env", id = `id:${files.find((f) => f.name === ".env")!.id}`;
  for (const r of [await use("read", { file }), await use("read", { file: id }), await use("move", { file: id, name: "env.txt" }), await use("write", { path: file, text: "x" })]) assert.match(r, /keys or passwords/);
});

test("reads Word, Excel and PowerPoint", async () => {
  const d = mkdtempSync(join(tmpdir(), "o-"));
  const zip = (name: string, parts: Record<string, string>) => { const at = join(d, name + "-x"); for (const [p, t] of Object.entries(parts)) { mkdirSync(join(at, p, ".."), { recursive: true }); writeFileSync(join(at, p), t); } execFileSync("python3", ["-c", "import sys,shutil;shutil.make_archive(sys.argv[1],'zip',sys.argv[2])", join(d, name), at]); add("", name, readFileSync(join(d, `${name}.zip`))); };
  zip("a.docx", { "word/document.xml": "<w:document><w:p><w:r><w:t>Hi &amp; bye</w:t></w:r></w:p><w:p><w:t>Two</w:t></w:p></w:document>" });
  zip("b.xlsx", { "xl/workbook.xml": '<workbook><sheets><sheet name="Budget" sheetId="1" r:id="rId1"/></sheets></workbook>', "xl/_rels/workbook.xml.rels": '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>', "xl/sharedStrings.xml": "<sst><si><t>Rent</t></si></sst>", "xl/worksheets/sheet1.xml": '<worksheet><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1"/><c r="C1"><v>5</v></c></row></worksheet>' });
  zip("c.pptx", { "ppt/slides/slide1.xml": "<p><a:p><a:t>First</a:t></a:p></p>", "ppt/slides/slide10.xml": "<p><a:p><a:t>Last</a:t></a:p></p>", "ppt/slides/slide2.xml": "<p><a:p><a:t>Mid</a:t></a:p></p>" });
  add("", "broken.docx", "not a zip");
  assert.equal((await use("read", { file: "a.docx" })).text, "Hi & bye\nTwo");
  assert.equal((await use("read", { file: "b.xlsx" })).text, "## Budget\nA1=Rent\tC1=5");
  assert.match((await use("read", { file: "c.pptx" })).text, /First[\s\S]*Mid[\s\S]*Last/);
  assert.match(await use("read", { file: "broken.docx" }), /couldn't be opened/);
});

test("renews itself once for many calls, and says so when Microsoft ends it", async () => {
  const renewals = () => app.sent.filter((s) => s.url.includes("/token") && s.body.includes("grant_type=refresh_token")).length, was = renewals();
  live = "expired";
  assert.ok((await Promise.all([use("list"), use("list"), use("list")])).every((r) => r.items));
  assert.equal(renewals(), was + 1);
  live = "expired"; ended = true;
  assert.match(await use("list"), /ended the connection/);
  assert.deepEqual([(await drive()).on, /ended/.test((await drive()).lost)], [false, true]);
  ended = false;
  assert.equal((await back({ state: new URL((await app.call("onedrive", { id: ID, secret: "" })).body.url).searchParams.get("state")!, code: "good" })).status, 200);
  await app.call("onedrive-drop", {});
  assert.match(await use("list"), /isn't connected/);
});
