import { importJWK, SignJWT, type JWK } from "jose";
import type { Push } from "./bell.ts";

// A notification on somebody's phone. It goes through the phone's maker (Apple, Google), who gets to see that there
// is one but not what it says: RFC 8291 locks it for that one phone, RFC 8292 says that it comes from us.

export type PushKeys = {
  /** The public half, which phones ask for. */
  PUSH_KEY?: string;
  /** The private half, as a JWK. A secret. */
  PUSH_SECRET?: string;
};

const fromBase64 = (text: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(atob(text.replaceAll("-", "+").replaceAll("_", "/")), (sign) => sign.charCodeAt(0));
const utf8 = (text: string) => new TextEncoder().encode(text);
const joined = (...parts: Uint8Array[]): Uint8Array<ArrayBuffer> => {
  const all = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  parts.reduce((at, part) => (all.set(part, at), at + part.length), 0);
  return all;
};

async function derive(
  secret: Uint8Array<ArrayBuffer>,
  salt: Uint8Array<ArrayBuffer>,
  info: Uint8Array<ArrayBuffer>,
  length: number,
) {
  const key = await crypto.subtle.importKey("raw", secret, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, length * 8));
}

export async function lock(words: string, { p256dh, auth }: Push): Promise<Uint8Array<ArrayBuffer>> {
  const curve = { name: "ECDH", namedCurve: "P-256" };
  const theirs = fromBase64(p256dh);
  const pair = (await crypto.subtle.generateKey(curve, true, ["deriveBits"])) as CryptoKeyPair;
  const ours = new Uint8Array((await crypto.subtle.exportKey("raw", pair.publicKey)) as ArrayBuffer);
  const their = await crypto.subtle.importKey("raw", theirs, curve, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: their }, pair.privateKey, 256));
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const secret = await derive(shared, fromBase64(auth), joined(utf8("WebPush: info\0"), theirs, ours), 32);
  const key = await derive(secret, salt, utf8("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await derive(secret, salt, utf8("Content-Encoding: nonce\0"), 12);
  const aes = await crypto.subtle.importKey("raw", key, "AES-GCM", false, ["encrypt"]);
  // the 2 says that this is all of it
  const locked = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: nonce },
    aes,
    joined(utf8(words), new Uint8Array([2])),
  );
  return joined(salt, new Uint8Array([0, 0, 16, 0, ours.length]), ours, new Uint8Array(locked));
}

/** Resolves with false when that phone doesn't want any more, so it can be forgotten. */
export async function deliver({ PUSH_KEY, PUSH_SECRET }: PushKeys, push: Push, words: string): Promise<boolean> {
  if (!PUSH_KEY || !PUSH_SECRET) return true;
  try {
    // they ask for an address to write to when something is wrong; there is none that anyone should have
    const token = await new SignJWT({ sub: "mailto:nobody@example.com" })
      .setProtectedHeader({ typ: "JWT", alg: "ES256" })
      .setAudience(new URL(push.endpoint).origin)
      .setExpirationTime("12h")
      .sign(await importJWK(JSON.parse(PUSH_SECRET) as JWK, "ES256"));
    const answer = await fetch(push.endpoint, {
      method: "POST",
      headers: {
        Authorization: `vapid t=${token}, k=${PUSH_KEY}`,
        "Content-Encoding": "aes128gcm",
        "Content-Type": "application/octet-stream",
        // worth a few hours of waiting for a phone that is off, not more
        TTL: "14400",
      },
      body: await lock(words, push),
      signal: AbortSignal.timeout(15_000),
    });
    if (!answer.ok) console.warn(`dumpster: a push service answered ${answer.status}`);
    return answer.status !== 404 && answer.status !== 410;
  } catch (error) {
    console.warn("dumpster: a notification did not go out", error);
    return true;
  }
}
