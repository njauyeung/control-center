/** The front door: sign-in, the page, its API, and the connector bots use. */
import { AuthorizationError, CimdFetchError, type OAuthHelpers, OAuthProvider } from "@cloudflare/workers-oauth-provider";
import { ARCHIVE, Center, type Env, type Result } from "./center.ts";
import { botAt, botFrom, KEY_PREFIX, toolsFor } from "./bots/index.ts";
import { BIGGEST } from "./files.ts";
import { mcp } from "./mcp.ts";

export { Center };
type AppEnv = Env & { OAUTH_PROVIDER: OAuthHelpers };

const center = (env: Env) => env.CENTER.get(env.CENTER.idFromName("me"));
const COOKIE = "__Host-control-center";
const cookie = (r: Request) => r.headers.get("Cookie")?.match(new RegExp(`${COOKIE}=([\\w-]+)`))?.[1] ?? "";
const setCookie = (v: string, age: number) => `${COOKIE}=${v}; Path=/; Max-Age=${age}; HttpOnly; Secure; SameSite=Strict`;
const who = (r: Request) => r.headers.get("CF-Connecting-IP") ?? "local";
const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...headers } });
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** A file goes out as a download, except a plain picture, so nothing in it can run as part of this app. */
const give = (f: { name: string; type: string; data: Uint8Array } | null) => !f ? json({ error: "That file is gone, or its link has run out." }, 404)
  : new Response(f.data, { headers: { "Content-Type": /^image\/(png|jpeg|gif|webp)$|^application\/pdf$/.test(f.type) ? f.type : "application/octet-stream", "Content-Disposition": `${/^image\/(png|jpeg|gif|webp)$/.test(f.type) ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(f.name)}`,
    "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "X-Robots-Tag": "noindex", "Content-Security-Policy": "default-src 'none'; sandbox" } });

async function api(request: Request, env: AppEnv, path: string): Promise<Response> {
  const c = center(env), url = new URL(request.url), post = request.method === "POST";
  // Only this app's own page may change anything.
  if (post && request.headers.get("Origin") !== url.origin) return json({ error: "Not allowed." }, 403);
  // A file comes as it is, not as JSON. Its name is in a header, so it never shows up in an address.
  if (post && path === "file") {
    if (!(await c.signedIn(cookie(request)))) return json({ error: "Sign in again.", signIn: true }, 401);
    // One that is a little too big is read anyway. Hanging up halfway shows as a lost connection instead of the reason.
    if (Number(request.headers.get("Content-Length") ?? 0) > 4 * BIGGEST) return json({ error: "That file is over 5 MB." }, 400);
    let name = ""; try { name = decodeURIComponent(request.headers.get("X-File-Name") ?? ""); } catch { /* an odd name isn't worth losing the file over */ }
    const r = await c.addFile(name, request.headers.get("Content-Type") ?? "", new Uint8Array(await request.arrayBuffer()));
    return r.ok ? json(r.value) : json({ error: r.error }, 400);
  }
  if (post && path === "icon") {
    if (!(await c.signedIn(cookie(request)))) return json({ error: "Sign in again.", signIn: true }, 401);
    if (Number(request.headers.get("Content-Length") ?? 0) > 600_000) return json({ error: "That picture is too big." }, 400);
    const r = await c.setFace(url.searchParams.get("id") ?? "", new Uint8Array(await request.arrayBuffer()));
    return r.ok ? json({ ok: true }) : json({ error: r.error }, 400);
  }
  const d: Record<string, any> = post ? await request.json<Record<string, any>>().catch(() => ({})) : {};
  const s = (k: string) => (typeof d[k] === "string" ? (d[k] as string) : "");
  const out = (r: Result<unknown>) => (r.ok ? json(r.value ?? { ok: true }) : json({ error: r.error }, 400));

  if (post && path === "sign-in") {
    const r = await c.signIn(s("password"), who(request));
    return r.ok ? json({ ok: true }, 200, { "Set-Cookie": setCookie(r.value, 90 * 86400) }) : json({ error: r.error }, 400);
  }
  if (!(await c.signedIn(cookie(request)))) return json({ error: "Sign in again.", signIn: true, setPassword: (env.APP_PASSWORD ?? "").length < 12 }, 401);

  if (!post) switch (path) {
    case "state": await c.catchUp(env.VERSION?.id ?? ""); return json({ ...(await c.state()), build: env.VERSION?.id ?? "" });
    case "chat": return json(await c.talk());
    case "report": { const r = await c.report(url.searchParams.get("id") ?? ""); return r ? json(r) : json({ error: "That report is gone. Refresh the page." }, 404); }
    case "history": try { return json(await c.history(url.searchParams.get("agent") ?? "")); } catch { return json({ error: "The history couldn't be read from GitHub just now." }, 502); }
    case "notices": { const n = await c.notices(); return json(n.length ? n : await c.lastNotice()); }
    case "backup": return json(await c.backup(), 200, { "Content-Disposition": `attachment; filename="control-center-backup-${new Date().toISOString().slice(0, 10)}.json"` });
    case "file": return give(await c.ownFile(url.searchParams.get("id") ?? ""));
    case "icon": { const f = await c.face(url.searchParams.get("id") ?? ""); return f ? new Response(f.data, { headers: { "Content-Type": f.type, "Cache-Control": "private, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; sandbox" } }) : json({ error: "There is no picture." }, 404); }
    case "push-key": return json({ key: await c.pushKey() });
  }
  else switch (path) {
    case "sign-out": await c.signOut(cookie(request)); return json({ ok: true }, 200, { "Set-Cookie": setCookie("", 0) });
    case "refresh": return out(await c.refresh());
    case "repo": return out(await c.connectRepo(s("repo"), s("token"), s("queue"), s("prefs")));
    case "switch": return out(await c.switchAgent(d));
    case "switch-preview": return json(await c.preview(d));
    case "switch-step": return out(await c.moveStep(s("id"), s("what")));
    case "usage": return out(await c.askUsage(s("bot")));
    case "logins": return out(await c.askLogins(s("bot")));
    case "job-save": return out(await c.saveJob(d));
    case "task-add": return out(await c.addTask(d));
    case "flow-save": return out(await c.saveFlow(d));
    case "flow-turn": return out(await c.turnFlow(s("id"), d.on === true));
    case "flow-run": return out(await c.runFlow(s("id")));
    case "flow-step": return out(await c.flowStep(s("id"), s("what"), s("note")));
    case "flow-plan": return out(await c.planFlow(s("name"), s("goal")));
    case "flow-remove": await c.removeFlow(s("id")); return json({ ok: true });
    case "icon-drop": await c.dropFace(s("id")); return json({ ok: true });
    case "job-move": return out(await c.moveRoutine(s("id")));
    case "job-turn": return out(await c.turnJob(s("id"), d.on === true));
    case "job-run": return out(await c.runJob(s("id"), s("note")));
    case "job-remove": await c.removeJob(s("id")); return json({ ok: true });
    case "runner": return out(await c.connectLink(s("bot") || "claude", s("url"), s("key")));
    case "runner-test": return out(await c.testBot(s("bot") || "claude"));
    case "runner-drop": return out(await c.dropLink(s("bot") || "claude"));
    case "decide": return out(await c.decide(d));
    case "instruct": return out(await c.instruct(d));
    case "say": return out(await c.say(d));
    case "chat-read": await c.read(); return json({ ok: true });
    case "send-held": return out(await c.sendHeld(s("bot"), s("agent")));
    case "queue-move": return out(await c.moveQueue(s("name")));
    case "task-back": await c.taskBack(s("agent"), s("id")); return json({ ok: true });
    case "task-cancel": return out(await c.taskCancel(s("agent"), s("id")));
    case "undecide": await c.undecide(s("id")); return json({ ok: true });
    case "channel-test": return out(await c.testChannel(s("name")));
    case "change": return out(await c.changeRoutine(s("id"), s("action"), s("detail")));
    case "change-cancel": await c.cancelChange(s("id")); return json({ ok: true });
    case "restore": return out(await c.restore(d));
    case "onedrive": return out(await c.driveBegin(s("id"), s("secret"), `${url.origin}/onedrive/callback`));
    case "onedrive-drop": await c.driveDrop(); return json({ ok: true });
    case "key": return out(await c.makeKey(s("id")));
    case "key-drop": await c.dropKey(s("id")); return json({ ok: true });
    case "bot-add": return out(await c.addBot(s("name"), s("home")));
    case "bot-remove": await c.removeBot(s("id")); return json({ ok: true });
    case "phone-add": return out(await c.addPhone(s("endpoint"), url.origin));
    case "phone-remove": await c.removePhone(s("endpoint")); return json({ ok: true });
    case "step-save": return out(await c.saveStep(d));
    case "step-job": return out(await c.stepJob(s("id")));
    case "step-remove": return out(await c.removeStep(s("id")));
    case "report-remove": await c.removeReport(s("id")); return json({ ok: true });
    case "alert": await c.setAlert(s("kind"), d.on === true); return json({ ok: true });
    case "repair": return out(await c.repair(s("key"), s("note")));
    case "fix": return out(await c.fixBreak(Number(d.id), s("fix")));
  }
  return json({ error: "Not found." }, 404);
}

/** The page where you let a bot connect. The password is asked every time, because this hands out access. */
async function authorize(request: Request, env: AppEnv): Promise<Response> {
  const oauth = env.OAUTH_PROVIDER;
  const page = (inner: string, headers: Headers, status = 200) => {
    headers.set("Content-Type", "text/html; charset=utf-8");
    return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Connect to Control Center</title><style>:root{color-scheme:light dark}body{font:16px/1.5 system-ui,sans-serif;max-width:400px;margin:12vh auto;padding:0 20px}h1{font-size:22px;line-height:1.25}input{font:inherit;width:100%;box-sizing:border-box;padding:10px 12px;border:1px solid #8886;border-radius:8px;margin:6px 0 16px}button{font:inherit;font-weight:600;padding:10px 16px;border-radius:8px;border:1px solid #8886;background:none;color:inherit;margin-right:8px}button[value=yes]{background:light-dark(#18181b,#f4f4f5);color:light-dark(#fff,#18181b)}.e{color:light-dark(#d4183d,#fb7185)}</style>${inner}</html>`, { status, headers });
  };
  const show = async (req: Awaited<ReturnType<OAuthHelpers["parseAuthRequest"]>>, error = "") => {
    const d = await oauth.describeConsent(req), c = await oauth.beginConsent(req);
    return page(`<h1>Let ${esc(d.clientName)} use your Control Center?</h1><p>It could read your agents and queue, receive the answers, messages and work you send it, report its runs and schedules, save reports for you, and suggest jobs. It could not turn a job on or start one.${toolsFor(botFrom(d.redirectHost)).some((t) => t.startsWith("onedrive_")) ? " If OneDrive is connected, it could also read, add, change and move your files there." : ""}</p><p>Access goes to <strong>${esc(d.redirectHost)}</strong>.${d.redirectIsLoopback ? " That is an app on your computer. Continue only if you just started this." : ""} Continue only if you were adding this connector.</p>
<form method="post"><input type="hidden" name="handle" value="${esc(c.handle)}"><label>Control Center password<input type="password" name="password" autocomplete="current-password" autofocus></label>${error && `<p class="e" role="alert">${esc(error)}</p>`}<button name="go" value="yes">Allow</button><button name="go" value="no">Cancel</button></form>`, c.headers, error ? 400 : 200);
  };
  try {
    if (request.method !== "POST") return await show(await oauth.parseAuthRequest(request));
    const form = await request.formData(), handle = String(form.get("handle") ?? "");
    if (form.get("go") !== "yes") return new Response(null, { status: 302, headers: (await oauth.denyConsent(request, handle)).headers });
    const ok = await center(env).signIn(String(form.get("password") ?? ""), who(request));
    const approved = await oauth.approveConsent(request, handle, {});
    if (!ok.ok) return await show(approved.request, ok.error);
    const { redirectTo } = await oauth.completeAuthorization({ request: approved.request, userId: "me", metadata: {}, scope: approved.request.scope, props: { bot: botFrom(new URL(approved.request.redirectUri).hostname) } });
    approved.headers.set("Location", redirectTo);
    return new Response(null, { status: 302, headers: approved.headers });
  } catch (e) {
    if (e instanceof AuthorizationError && e.redirectTo) return Response.redirect(e.redirectTo, 302);
    if (e instanceof AuthorizationError || e instanceof CimdFetchError) return page("<h1>This request expired or isn't valid</h1><p>Go back to the app you were connecting and start again.</p>", new Headers(), 400);
    throw e;
  }
}

/** Where Microsoft returns you. The session cookie doesn't come along from another site, so the one-time state stands in for it. */
async function driveBack(request: Request, env: AppEnv): Promise<Response> {
  const q = new URL(request.url).searchParams, r = await center(env).driveFinish(q.get("state") ?? "", q.get("code") ?? "", q.get("error_description") ?? q.get("error") ?? "");
  const headers = { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'" };
  return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>OneDrive</title><style>:root{color-scheme:light dark}body{font:16px/1.5 system-ui,sans-serif;max-width:400px;margin:12vh auto;padding:0 20px}h1{font-size:22px}a{color:inherit}</style><h1>${r.ok ? "OneDrive is connected" : "OneDrive isn't connected"}</h1><p>${r.ok ? "Next, refresh the Control Center plugin in ChatGPT so it sees the new tools." : esc(r.error)}</p><p><a href="/#settings">Back to Control Center</a></p></html>`, { status: r.ok ? 200 : 400, headers });
}

const app = {
  async fetch(request: Request, env: AppEnv): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (pathname === "/authorize") return authorize(request, env);
    if (pathname === "/onedrive/callback") return driveBack(request, env);
    // Open to anyone, because what polls it can't keep a secret. It must stay two numbers.
    if (pathname === "/api/muse/ping" && request.method === "GET") return json(await center(env).ping("muse"));
    // A bot's private link to one file. The long random part is the key, and it stops working after an hour.
    if (pathname.startsWith("/files/") && request.method === "GET") return give(await center(env).linkedFile(pathname.split("/")[2] ?? ""));
    if (pathname.startsWith("/api/")) return api(request, env, pathname.slice(5));
    const asset = await env.ASSETS.fetch(request), res = new Response(asset.body, asset);
    res.headers.set("Content-Security-Policy", "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'; manifest-src 'self'; worker-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
    res.headers.set("X-Content-Type-Options", "nosniff");
    res.headers.set("Referrer-Policy", "no-referrer");
    return res;
  },
};
// Sign-ins made before bots were told apart carry no name. Only Claude had connected by then.
const connector = { fetch: (request: Request, env: AppEnv, ctx: ExecutionContext) => mcp(request, center(env), botAt(new URL(request.url).pathname, (ctx.props as { bot?: string })?.bot ?? "claude")) };

// The connector's address is part of every key it hands out, so there is one provider per address.
const providers = new Map<string, OAuthProvider<AppEnv>>();
function provider(origin: string) {
  let p = providers.get(origin);
  if (!p) providers.set(origin, p = new OAuthProvider<AppEnv>({
    apiRoute: "/mcp", apiHandler: connector as any, defaultHandler: app as any,
    authorizeEndpoint: "/authorize", tokenEndpoint: "/oauth/token", clientRegistrationEndpoint: "/oauth/register",
    scopesSupported: ["control-center", "offline_access"], requiredScopes: ["control-center"],
    resourceMetadata: { resource: `${origin}/mcp`, authorization_servers: [origin] },
    clientIdMetadataDocumentEnabled: true, refreshTokenTTL: 180 * 86400,
  }));
  return p;
}

export default {
  async fetch(request: Request, env: AppEnv, ctx: ExecutionContext) {
    const url = new URL(request.url), key = request.headers.get("Authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1] ?? "";
    if (url.pathname === "/mcp" && key.startsWith(KEY_PREFIX)) {
      const bot = await center(env).keyOwner(key);
      return bot && bot !== ARCHIVE ? mcp(request, center(env), bot) : json({ error: "That key was replaced or removed. Make a new one in Control Center." }, 401);
    }
    // The queue repo's daily run. It reads finished work, saves it, then says what it saved.
    if (url.pathname === "/archive") {
      if (!key.startsWith(KEY_PREFIX) || (await center(env).keyOwner(key)) !== ARCHIVE) return json({ error: "That key can't read the archive. Make one in Control Center, under Settings, Queues." }, 401);
      if (request.method === "GET") return json(await center(env).archive());
      const d = await request.json<{ saved?: unknown }>().catch(() => ({ saved: null }));
      return Array.isArray(d.saved) ? json(await center(env).archived(d.saved.filter((p): p is string => typeof p === "string"))) : json({ error: "Send the paths that were saved." }, 400);
    }
    return provider(url.origin).fetch(request, env, ctx);
  },
  async scheduled(_: ScheduledController, env: AppEnv) { await center(env).tick(); },
} satisfies ExportedHandler<AppEnv>;
