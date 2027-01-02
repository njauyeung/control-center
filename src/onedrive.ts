/** The owner's OneDrive, for bots that have no way of their own to reach it. Everything Microsoft needs is in here. */
import { UserError } from "./jobs.ts";
import { OFFICE, words } from "./office.ts";

const LOGIN = "https://login.microsoftonline.com/consumers/oauth2/v2.0", GRAPH = "https://graph.microsoft.com/v1.0/me/drive";
const SCOPE = "https://graph.microsoft.com/Files.ReadWrite offline_access", CLIP = 50_000, BIGGEST = 15_000_000, DAY = 864e5;
/** Where a bot puts what it would have deleted. */
const BIN = "_to_delete";
const TEXT = /\.(md|markdown|txt|csv|tsv|json|jsonl|ya?ml|xml|html?|css|js|mjs|ts|tsx|jsx|py|r|sql|sh|ics|srt|vtt|toml|ini|log|bas|vba|svg)$/i;
/** Files that hold keys stay out of every bot's reach. */
const SECRET = /^\.env|^\.?secrets?(\.|$)|^id_(rsa|ed25519)|\.(pem|key|p12|pfx|kdbx)$/i;

type Saved = { id: string; secret: string; refresh?: string; access?: string; until?: number; renewed?: number; who?: string; lost?: string };
type Start = { state: string; verifier: string; back: string; at: number; id: string; secret: string };
type Store = { get<T>(key: string): T | null; set(key: string, value: unknown): void };
type Item = { id: string; name: string; eTag: string; size?: number; folder?: { childCount?: number }; file?: object; lastModifiedDateTime?: string; webUrl?: string; parentReference?: { path?: string } };
export type Ask = { do: "list" | "search" | "read" | "write" | "make_folder" | "move"; [k: string]: unknown };

const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const random = () => b64(crypto.getRandomValues(new Uint8Array(32)));
const parts = (path: string) => {
  const p = path.split("/").map((s) => s.trim()).filter(Boolean);
  if (p.some((s) => s === "." || s === ".." || /[\\:*?"<>|]/.test(s))) throw new UserError(`"${path}" isn't a path OneDrive can use. Write it like Work/Notes/plan.md.`);
  return p;
};
const safe = (name: string) => { if (SECRET.test(name)) throw new UserError(`${name} looks like it holds keys or passwords, so bots can't use it.`); };

export class OneDrive {
  private renewing?: Promise<string>;
  private store: Store;
  private lost: (why: string) => Promise<void>;
  constructor(store: Store, lost: (why: string) => Promise<void>) { this.store = store; this.lost = lost; }
  private saved() { return this.store.get<Saved>("onedrive"); }

  /** What the page shows. Never the secret or a token. */
  status() { const s = this.saved(); return { on: !!s?.refresh, who: s?.who ?? "", id: s?.id ?? "", lost: s?.lost ?? "" }; }

  /** Gives the Microsoft sign-in address. Nothing replaces a working connection until that sign-in succeeds. */
  async begin(id: string, secret: string, back: string): Promise<{ url: string }> {
    id = id.trim(); secret = secret.trim();
    const had = this.saved();
    if (!secret && had?.id === id) secret = had.secret;
    if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) throw new UserError("That isn't an Application (client) ID. Copy it from your app's Overview page in Entra.");
    if (!secret) throw new UserError("Paste a client secret from your app in Entra.");
    if (/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(secret)) throw new UserError("That is the secret's ID. Copy the Value column instead. If Entra hides it, make a new secret.");
    const s: Start = { state: random(), verifier: random(), back, at: Date.now(), id, secret };
    this.store.set("onedrive-start", s);
    const challenge = b64(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s.verifier))));
    return { url: `${LOGIN}/authorize?${new URLSearchParams({ client_id: id, response_type: "code", redirect_uri: back, response_mode: "query", scope: SCOPE, state: s.state, code_challenge: challenge, code_challenge_method: "S256", prompt: "select_account" })}` };
  }
  /** Only the browser that was just sent to Microsoft knows `state`, and it works once. */
  async finish(state: string, code: string, error: string): Promise<null> {
    const s = this.store.get<Start>("onedrive-start");
    if (!s || !state || s.state !== state || Date.now() - s.at > 10 * 60_000) throw new UserError("That sign-in expired. Open Settings, OneDrive, and press Connect again.");
    this.store.set("onedrive-start", null);
    if (!code) throw new UserError(/access_denied/.test(error) ? "You didn't allow access, so nothing changed." : `Microsoft refused: ${error.slice(0, 300) || "no reason given"}`);
    const t = await this.token(s, { grant_type: "authorization_code", code, redirect_uri: s.back, code_verifier: s.verifier });
    if (!t.refresh_token) throw new UserError("Microsoft didn't give lasting access. Add offline_access to the app's permissions, then connect again.");
    const r = await fetch(`${GRAPH}?$select=driveType,owner`, { headers: { Authorization: `Bearer ${t.access_token}` }, signal: AbortSignal.timeout(20_000) });
    if (!r.ok) throw new UserError("Microsoft signed you in, but wouldn't open your OneDrive. Add Files.ReadWrite to the app's delegated permissions, then connect again.");
    const d = await r.json<{ owner?: { user?: { displayName?: string } } }>();
    this.store.set("onedrive", { id: s.id, secret: s.secret, refresh: t.refresh_token, access: t.access_token, until: Date.now() + t.expires_in * 1000, renewed: Date.now(), who: d.owner?.user?.displayName ?? "" } satisfies Saved);
    return null;
  }
  drop() { this.store.set("onedrive", null); this.store.set("onedrive-start", null); }
  /** Access lapses when it isn't used for months, so it is renewed once a day. */
  async keep() { const s = this.saved(); if (s?.refresh && Date.now() - (s.renewed ?? 0) > DAY) await this.access(true).catch(() => {}); }

  private async token(app: { id: string; secret: string }, more: Record<string, string>) {
    const r = await fetch(`${LOGIN}/token`, { method: "POST", body: new URLSearchParams({ client_id: app.id, client_secret: app.secret, scope: SCOPE, ...more }), signal: AbortSignal.timeout(20_000) });
    const d = await r.json<any>().catch(() => ({}));
    if (r.ok && d.access_token) return d as { access_token: string; refresh_token?: string; expires_in: number };
    const why = String(d.error_description ?? ""), e = new UserError(
      /AADSTS7000222/.test(why) ? "The app's client secret has expired. Make a new one in Entra, then connect again."
      : d.error === "invalid_client" ? "Microsoft refused the client secret. Copy the secret's Value, not its ID, then connect again."
      : d.error === "invalid_grant" ? "Microsoft ended the connection. Connect OneDrive again in Settings."
      : `Microsoft refused the sign-in${d.error ? ` (${String(d.error).slice(0, 60)})` : ""}. Try again in a few minutes.`);
    throw Object.assign(e, { ended: ["invalid_client", "invalid_grant"].includes(d.error) });
  }
  private async access(fresh = false): Promise<string> {
    const s = this.saved();
    if (!s?.refresh) throw new UserError(s?.lost || "OneDrive isn't connected. The owner can connect it in Control Center, under Settings, OneDrive.");
    if (!fresh && s.access && (s.until ?? 0) > Date.now() + 120_000) return s.access;
    // Microsoft swaps the refresh token each time, so only one renewal may run at once.
    return this.renewing ??= (async () => {
      try {
        const t = await this.token(s, { grant_type: "refresh_token", refresh_token: s.refresh! });
        if (this.saved()?.refresh === s.refresh) this.store.set("onedrive", { ...s, refresh: t.refresh_token ?? s.refresh, access: t.access_token, until: Date.now() + t.expires_in * 1000, renewed: Date.now() });
        return t.access_token;
      } catch (e: any) {
        if (e.ended && this.saved()?.refresh === s.refresh) { this.store.set("onedrive", { id: s.id, secret: s.secret, who: s.who, lost: e.message }); await this.lost(e.message); }
        throw e;
      } finally { this.renewing = undefined; }
    })();
  }

  private async call(path: string, init: { method?: string; headers?: Record<string, string>; body?: string } = {}): Promise<Response> {
    const go = async (fresh: boolean) => fetch(GRAPH + path, { ...init, redirect: "manual", headers: { ...init.headers, Authorization: `Bearer ${await this.access(fresh)}` }, signal: AbortSignal.timeout(45_000) });
    let r = await go(false);
    if (r.status === 401) r = await go(true);
    if (r.status < 400) return r;
    const d = await r.json<any>().catch(() => ({})), code = String(d.error?.code ?? "");
    throw Object.assign(new UserError(
      r.status === 404 ? "OneDrive has nothing there. Check the path with onedrive_list, or find it with onedrive_search."
      : r.status === 412 ? "That file changed after you read it. Read it again, then make your change to the new version."
      : r.status === 409 ? "Something with that name is already there. Choose another name, or read it first to change it."
      : r.status === 423 ? "That file is open or locked. Try again later."
      : r.status === 429 || r.status >= 500 ? "OneDrive is busy. Wait a minute, then try again."
      : r.status === 507 ? "OneDrive is full."
      : `OneDrive refused that${code ? ` (${code.slice(0, 60)})` : ""}.`), { status: r.status });
  }
  private at(p: string[]) { return p.length ? `/root:/${p.map(encodeURIComponent).join("/")}:` : "/root"; }
  /** A path, or "id:" and an id from a search. */
  private async item(ref: string): Promise<Item> {
    const id = ref.match(/^id:([\w!.-]+)$/)?.[1];
    return (await this.call(id ? `/items/${encodeURIComponent(id)}` : this.at(parts(ref)).replace(/:$/, ""))).json<Item>();
  }
  private show(i: Item, folder?: string) {
    const up = folder ?? (i.parentReference?.path?.includes("root:") ? i.parentReference.path.split("root:")[1].split("/").filter(Boolean).map((s) => { try { return decodeURIComponent(s); } catch { return s; } }).join("/") : undefined);
    return { ...(up === undefined ? { name: i.name } : { path: up ? `${up}/${i.name}` : i.name }), id: `id:${i.id}`, ...(i.folder ? { folder: true, items: i.folder.childCount } : { size: i.size }), changed: i.lastModifiedDateTime };
  }
  private async page(path: string, q: Record<string, string>, next: string, folder?: string) {
    const d = await (await this.call(`${path}?${new URLSearchParams({ ...q, ...(next && { $skiptoken: next }) })}`)).json<{ value: Item[]; "@odata.nextLink"?: string }>();
    const more = d["@odata.nextLink"] && new URL(d["@odata.nextLink"]).searchParams.get("$skiptoken");
    return { items: d.value.map((i) => this.show(i, folder)), ...(more && { next: more }) };
  }
  private async newFolder(up: string[], name: string) {
    return (await this.call(`${this.at(up)}/children`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, folder: {}, "@microsoft.graph.conflictBehavior": "fail" }) })).json<Item>();
  }

  async ask(a: Ask): Promise<unknown> {
    const s = (k: string) => (typeof a[k] === "string" ? (a[k] as string) : "");
    switch (a.do) {
      case "list": { const p = parts(s("folder")); return this.page(`${this.at(p)}/children`, { $top: "200", $orderby: "name" }, s("next"), p.join("/")); }
      case "search": {
        const words = s("query").trim();
        if (!words) throw new UserError("Say what to search for.");
        return this.page(`${this.at(parts(s("folder")))}/search(q='${encodeURIComponent(words.replace(/'/g, "''"))}')`, { $top: "50" }, s("next"));
      }
      case "read": return this.read(s("file"), Number(a.offset) || 0);
      case "write": return this.write(s("path"), s("text"), s("version"));
      case "make_folder": {
        const p = parts(s("path")), name = p.pop();
        if (!name) throw new UserError("Give the new folder's whole path.");
        return this.show(await this.newFolder(p, name), p.join("/"));
      }
      case "move": return this.move(s("file"), s("to"), s("name").trim());
    }
  }
  private async read(ref: string, offset: number) {
    const i = await this.item(ref);
    if (i.folder) throw new UserError("That is a folder. Use onedrive_list.");
    safe(i.name);
    const about = { ...this.show(i), version: i.eTag };
    if (!TEXT.test(i.name) && !OFFICE.test(i.name)) return { ...about, open: i.webUrl, note: "This kind of file can't be read here, only found and moved. Ask the owner to attach it." };
    if ((i.size ?? 0) > BIGGEST) throw new UserError("That file is over 15 MB, which is too big to read here.");
    let r = await this.call(`/items/${encodeURIComponent(i.id)}/content`);
    // The file comes from a one-time address that must not be sent the sign-in.
    const to = r.status >= 300 ? r.headers.get("Location") : null;
    if (to) r = await fetch(to, { signal: AbortSignal.timeout(45_000) });
    if (!r.ok) throw new UserError("OneDrive couldn't hand over that file. Try again.");
    const data = new Uint8Array(await r.arrayBuffer());
    let text: string;
    try { text = OFFICE.test(i.name) ? await words(i.name, data) : new TextDecoder().decode(data); } catch { throw new UserError("That file couldn't be opened. It may have a password, be damaged or be too big."); }
    const end = offset + CLIP;
    return { ...about, text: text.slice(offset, end), ...(end < text.length && { next_offset: end, length: text.length }) };
  }
  private async write(path: string, text: string, version: string) {
    const p = parts(path), name = p.at(-1);
    if (!name) throw new UserError("Give the file's whole path, including its name.");
    safe(name);
    if (!TEXT.test(name)) throw new UserError("Only text files can be written here, such as .md, .txt, .csv, .json or .html. Writing text into a Word, Excel or PDF file would break it.");
    if (version && (await this.item(p.join("/"))).eTag !== version) throw new UserError("That file changed after you read it. Read it again, then make your change to the new version.");
    const r = await this.call(`${this.at(p)}/content${version ? "" : "?@microsoft.graph.conflictBehavior=fail"}`, { method: "PUT", headers: { "Content-Type": "text/plain", ...(version && { "If-Match": version }) }, body: text });
    const i = await r.json<Item>();
    return { ...this.show(i, p.slice(0, -1).join("/")), version: i.eTag };
  }
  private async move(ref: string, to: string, name: string) {
    const i = await this.item(ref);
    if (!/^id:/.test(ref) && !parts(ref).length) throw new UserError("Say which file or folder to move.");
    safe(i.name);
    if (name) { parts(name); safe(name); if (name.includes("/")) throw new UserError("A name can't contain a slash. Put the folder in to."); }
    if (!to && !name) throw new UserError("Say which folder it goes to, or its new name.");
    let parent: Item | undefined;
    if (to) try { parent = await this.item(to === "/" ? "" : to); } catch (e: any) {
      if (e.status !== 404 || parts(to).join("/") !== BIN) throw e;
      parent = await this.newFolder([], BIN);
    }
    if (parent && !parent.folder) throw new UserError("That destination is a file, not a folder.");
    const r = await this.call(`/items/${encodeURIComponent(i.id)}?@microsoft.graph.conflictBehavior=fail`, { method: "PATCH", headers: { "Content-Type": "application/json", "If-Match": i.eTag }, body: JSON.stringify({ ...(parent && { parentReference: { id: parent.id } }), ...(name && { name }) }) });
    return this.show(await r.json<Item>(), to ? (/^id:/.test(to) ? undefined : parts(to).join("/")) : undefined);
  }
}
