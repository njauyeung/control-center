/**
 * Phone notifications. Each one is an empty nudge: the app then fetches the words itself,
 * so what they say never passes through Apple or Google.
 */
import { UserError } from "./bots.ts";

const HOSTS = /^(fcm\.googleapis\.com|[\w.-]+\.push\.apple\.com|[\w.-]+\.push\.services\.mozilla\.com|[\w.-]+\.notify\.windows\.com)$/;
const b64 = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b as ArrayBuffer))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const ALG = { name: "ECDSA", namedCurve: "P-256" };

export type Keys = { publicKey: string; privateJwk: JsonWebKey };

export async function makeKeys(): Promise<Keys> {
  const pair = (await crypto.subtle.generateKey(ALG, true, ["sign", "verify"])) as CryptoKeyPair;
  return {
    publicKey: b64((await crypto.subtle.exportKey("raw", pair.publicKey)) as ArrayBuffer),
    privateJwk: (await crypto.subtle.exportKey("jwk", pair.privateKey)) as JsonWebKey,
  };
}

export function checkEndpoint(endpoint: string): string {
  let u: URL;
  try { u = new URL(endpoint); } catch { throw new UserError("This browser gave a notification address I can't use."); }
  if (u.protocol !== "https:" || !HOSTS.test(u.hostname)) throw new UserError("This browser's notification service isn't supported.");
  return u.href;
}

/** Returns false when the phone has unsubscribed and the address should be forgotten. */
export async function nudge(endpoint: string, keys: Keys, contact: string, send: typeof fetch = fetch): Promise<boolean> {
  const part = (o: object) => b64(new TextEncoder().encode(JSON.stringify(o)));
  const head = `${part({ typ: "JWT", alg: "ES256" })}.${part({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: contact })}`;
  const key = await crypto.subtle.importKey("jwk", keys.privateJwk, ALG, false, ["sign"]);
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, new TextEncoder().encode(head));
  const res = await send(endpoint, {
    method: "POST", signal: AbortSignal.timeout(10_000),
    headers: { Authorization: `vapid t=${head}.${b64(sig)}, k=${keys.publicKey}`, TTL: "86400", Urgency: "high", "Content-Length": "0" },
  });
  return res.status !== 404 && res.status !== 410;
}
