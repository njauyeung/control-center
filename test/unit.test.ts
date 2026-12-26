import assert from "node:assert/strict";
import { test } from "node:test";
import { checkLink, DEFAULT_BOTS, deliver, UserError } from "../src/bots.ts";
import { checkEndpoint, makeKeys, nudge } from "../src/push.ts";
import { findings, type Routine, scan, schedule } from "../src/scan.ts";

const files = new Map([
  ["README.md", '| Folder | Channel | What it does | Runs |\n|---|---|---|---|\n| [`agents/comments/`](x) | comments (Grok Bot) | Drafts comments | Routine "Daily comments", 7 AM |\n| [`agents/jobs/`](x) | jobs | Finds jobs | Routine "Job sweep", Tue |\n'],
  ["agents/comments/instructions.md", "---\nname: comments\nstatus: live\n---\nRead `hooks/hooks.md` and `tools/gone.py`. Uses Attio and `github.com/me/my-voice`."],
  ["agents/comments/hooks/hooks.md", "Ask first."],
  ["agents/comments/data/queue/1.json", '{"id":"1","title":"Reply","rag":"red","added":"2020-01-01","draft":null}'],
  ["agents/comments/data/queue/bad.json", "{"],
  ["agents/jobs/instructions.md", "Find jobs."],
  ["agents/_old/instructions.md", "Ignored."],
]);
const s = scan(files, DEFAULT_BOTS, "duet", "me/agents");
const routine = (r: Partial<Routine>): Routine => ({ id: "1", bot: "claude", name: "A", schedule: "", enabled: true, nextRun: "", lastRun: "", lastStatus: "succeeded", apps: [], prompt: "", ...r });

test("reads agents, what they use and their queue", () => {
  assert.deepEqual(s.agents.map((a) => [a.name, a.bot, a.queue]), [["comments", "grok-bot", 1], ["jobs", "duet", 0]]);
  assert.deepEqual(s.agents[0].missing, ["tools/gone.py"]);
  assert.deepEqual(s.agents[0].reads.map((r) => r.name).sort(), ["Attio", "agents/comments/hooks/hooks.md", "me/my-voice"]);
  assert.equal(s.queue[0].draft, "");
});

test("flags a schedule that exists only on paper", () => {
  const titles = (r: Routine[]) => findings(s, r, "").map((f) => f.title);
  assert.ok(!titles([]).includes("jobs has no live schedule"));
  assert.ok(titles([routine({})]).includes("jobs has no live schedule"));
  assert.ok(!titles([routine({ name: "Job sweep" })]).includes("jobs has no live schedule"));
  assert.ok(titles([routine({ lastStatus: "failed" })]).includes("A did not finish its last run"));
  assert.ok(titles([routine({ apps: ["Gmail", "Attio", "Slack", "Calendly"], prompt: "write to me@gmail.com" })]).includes("A can reach 4 apps"));
});

test("writes schedules in plain words", () => {
  assert.equal(schedule("CRON_TZ=America/Toronto 47 6 * * 2-6"), "Tue-Sat 6:47 AM Toronto");
  assert.equal(schedule("36 0,12 * * *"), "Daily 12:36 AM, 12:36 PM UTC");
  assert.equal(schedule("*/5 * * * *"), "*/5 * * * *");
});

test("refuses anything that would bill per use", () => {
  const fire = "https://api.anthropic.com/v1/claude_code/routines/trig_1/fire";
  assert.throws(() => checkLink("claude", fire, "sk-ant-api03-x"), UserError);
  assert.throws(() => checkLink("claude", "https://api.anthropic.com/v1/messages", "sk-ant-oat01-x"), UserError);
  assert.throws(() => checkLink("webhook", "http://x.test/a", "k"), UserError);
  assert.equal(checkLink("claude", fire, "Authorization: Bearer sk-ant-oat01-x").key, "sk-ant-oat01-x");
});

test("explains a refused message", async () => {
  const reply = (status: number) => (async () => new Response("{}", { status })) as unknown as typeof fetch;
  const m = { id: "1", bot: "b", agent: "", text: "hi", recent: [] };
  await assert.rejects(deliver("webhook", { url: "https://x.test", key: "k" }, m, reply(401)), /key was refused/);
  await assert.rejects(deliver("webhook", { url: "https://x.test", key: "k" }, m, reply(429)), /limit/);
});

test("signs notifications correctly and only sends to real services", async () => {
  const keys = await makeKeys();
  let auth = "";
  const gone = (async (_: string, o: RequestInit) => { auth = (o.headers as Record<string, string>).Authorization; return new Response(null, { status: 410 }); }) as unknown as typeof fetch;
  assert.equal(await nudge("https://web.push.apple.com/abc", keys, "https://me.test", gone), false);
  const [, head, body, sig] = auth.match(/t=([\w-]+)\.([\w-]+)\.([\w-]+), k=/)!;
  const bin = (x: string) => Uint8Array.from(Buffer.from(x, "base64url"));
  const pub = await crypto.subtle.importKey("raw", bin(keys.publicKey), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
  assert.ok(await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, pub, bin(sig), new TextEncoder().encode(`${head}.${body}`)));
  assert.equal(JSON.parse(Buffer.from(body, "base64url").toString()).aud, "https://web.push.apple.com");
  assert.throws(() => checkEndpoint("https://evil.test/push.apple.com"), UserError);
});
