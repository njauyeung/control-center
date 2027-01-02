/** Runs the built app in Cloudflare's own runtime, with stand-ins for GitHub, the bots and the notification service. */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { convertV4MiniflareOptions, Miniflare, Response as MfResponse } from "miniflare";

export const PASSWORD = "correct horse battery";
export type Sent = { url: string; headers: Record<string, string>; body: string };

export async function start(tarball: Buffer | ((url: string) => Buffer | null), password = PASSWORD, port = 0, other?: (r: any, body: string) => Promise<any> | any) {
  const out = mkdtempSync(join(tmpdir(), "cc-"));
  execFileSync("npx", ["wrangler", "deploy", "--dry-run", "--outdir", out], { stdio: "ignore", env: { ...process.env, WRANGLER_SEND_METRICS: "false" } });
  const sent: Sent[] = [];
  const mf = new Miniflare(convertV4MiniflareOptions({
    port, workers: [{ name: "control-center", modules: [{ type: "ESModule", path: "worker.js", contents: readFileSync(join(out, "worker.js"), "utf8") }],
    compatibilityDate: "2026-12-01", compatibilityFlags: ["global_fetch_strictly_public"],
    bindings: { APP_PASSWORD: password }, kvNamespaces: ["OAUTH_KV"],
    durableObjects: { CENTER: { className: "Center", useSQLite: true } },
    assets: { directory: "public", binding: "ASSETS", routerConfig: { has_user_worker: true, invoke_user_worker_ahead_of_assets: true } },
    outboundService: async (r: any) => {
      const body = await r.text(), own = await other?.(r, body);
      sent.push({ url: r.url, headers: Object.fromEntries(r.headers), body });
      if (own) return own;
      if (r.url.includes("api.github.com")) {
        if (r.headers.get("authorization") !== "Bearer good") return new MfResponse("", { status: 401 });
        const repo = typeof tarball === "function" ? tarball(r.url) : tarball;
        return repo ? new MfResponse(repo) : new MfResponse("", { status: 404 });
      }
      if (r.url.includes("api.anthropic.com")) return MfResponse.json({ type: "routine_fire", claude_code_session_url: "https://claude.ai/code/session_1" });
      return new MfResponse(null, { status: 201 });
    },
  }] } as any));
  const url = (await mf.ready).origin;
  let cookie = "";
  const call = async (path: string, body?: object, extra: Record<string, string> = {}) => {
    const r = await fetch(`${url}/api/${path}`, { method: body ? "POST" : "GET", headers: { Cookie: cookie, Origin: url, ...extra }, body: body && JSON.stringify(body) });
    const set = r.headers.get("set-cookie");
    if (set) cookie = set.split(";")[0];
    return { status: r.status, body: (await r.json()) as any };
  };
  return { mf, url, sent, call, cookie: () => cookie };
}

/** Connects the way Claude does: register, ask the owner, swap the code for a key. */
export async function connect(url: string, password: string, redirect = "https://claude.ai/api/mcp/auth_callback"): Promise<string> {
  const j = async (r: Response) => (await r.json()) as any;
  const denied = await fetch(`${url}/mcp`, { method: "POST", body: "{}" });
  const meta = await j(await fetch(denied.headers.get("www-authenticate")!.match(/resource_metadata="([^"]+)"/)![1]));
  const server = await j(await fetch(`${meta.authorization_servers[0]}/.well-known/oauth-authorization-server`));
  const client = await j(await fetch(server.registration_endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ client_name: "Claude <b>", redirect_uris: [redirect], token_endpoint_auth_method: "none" }) }));
  const verifier = "v".repeat(50), challenge = createHash("sha256").update(verifier).digest("base64url");
  const ask = `${server.authorization_endpoint}?${new URLSearchParams({ response_type: "code", client_id: client.client_id, redirect_uri: redirect, code_challenge: challenge, code_challenge_method: "S256", state: "s", scope: "control-center offline_access", resource: meta.resource })}`;
  const page = await fetch(ask), html = await page.text();
  if (html.includes("Claude <b>")) throw Error("client name was not escaped");
  const res = await fetch(ask, { method: "POST", redirect: "manual", headers: { Cookie: page.headers.getSetCookie().map((c) => c.split(";")[0]).join("; "), Origin: url, "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ handle: html.match(/name="handle" value="([^"]+)"/)![1], password, go: "yes" }) });
  const code = new URL(res.headers.get("location") ?? "https://none.test").searchParams.get("code");
  if (!code) return "";
  const t = await j(await fetch(server.token_endpoint, { method: "POST", body: new URLSearchParams({ grant_type: "authorization_code", code, client_id: client.client_id, redirect_uri: redirect, code_verifier: verifier, resource: meta.resource }) }));
  return t.access_token ?? "";
}
