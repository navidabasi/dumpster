/**
 * The lock on this device: a code of six digits, and the phone's own Face ID or fingerprint next to it. It keeps
 * someone who picks up the phone out of the app. It does not encrypt what is on the phone, and the account itself
 * is guarded by our server, not by this.
 */
export type Lock = {
  salt: string;
  hash: string;
  rounds: number;
  /** The passkey that Face ID or a fingerprint opens. */
  bio?: string;
  misses: number;
  /** No tries before this moment. */
  until: number;
};

const KEY = "dumpster:lock";
const ROUNDS = 210_000;
/** This many are free. After that each wrong one makes them wait twice as long as the one before. */
const FREE = 5;
const LONGEST = 15 * 60;

/** Runs in the page's head: nothing of the app is seen before the lock is on (see [data-locked] in app.css). */
export const LOCK_SCRIPT = `try{if(localStorage.getItem("${KEY}")&&location.hash.indexOf("#see="))document.documentElement.dataset.locked="1"}catch(e){}`;

/** Browsers only do this on a safe connection. */
export const canLock = (): boolean => Boolean(globalThis.crypto?.subtle);

export function readLock(): Lock | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "null") as Lock | null;
  } catch {
    return null;
  }
}
/** Says whether it is really kept: a private window may refuse. */
export function writeLock(lock: Lock | null): boolean {
  try {
    if (lock) localStorage.setItem(KEY, JSON.stringify(lock));
    else localStorage.removeItem(KEY);
    return true;
  } catch {
    return false;
  }
}

const toText = (bytes: ArrayBuffer | Uint8Array): string => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const toBytes = (text: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(text), (sign) => sign.charCodeAt(0));
const random = (count: number): Uint8Array<ArrayBuffer> => crypto.getRandomValues(new Uint8Array(count));

async function scramble(code: string, salt: string, rounds: number): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(code), "PBKDF2", false, ["deriveBits"]);
  const how = { name: "PBKDF2", hash: "SHA-256", salt: toBytes(salt), iterations: rounds };
  return toText(await crypto.subtle.deriveBits(how, key, 256));
}

export async function newLock(code: string): Promise<Lock> {
  const salt = toText(random(16));
  return { salt, hash: await scramble(code, salt, ROUNDS), rounds: ROUNDS, misses: 0, until: 0 };
}

/** 111111, 121212, 123456, 987654 */
export const isEasy = (code: string): boolean =>
  new Set(code).size < 3 || "01234567890".includes(code) || "09876543210".includes(code);

/** Seconds until they may try again. */
export const waitFor = (lock: Lock): number => Math.max(0, Math.ceil((lock.until - Date.now()) / 1000));

/** Counts the try before looking, so closing the app halfway doesn't make it a free one. */
export async function fits(code: string): Promise<boolean> {
  const lock = readLock();
  if (!lock) return true;
  if (waitFor(lock)) return false;
  const misses = lock.misses + 1;
  const wait = misses < FREE ? 0 : Math.min(LONGEST, 30 * 2 ** (misses - FREE));
  writeLock({ ...lock, misses, until: Date.now() + wait * 1000 });
  if ((await scramble(code, lock.salt, lock.rounds)) !== lock.hash) return false;
  writeLock({ ...lock, misses: 0, until: 0 });
  return true;
}

// ---- Face ID, Touch ID, a fingerprint, Windows Hello: a passkey that stays on this device

export type Bio = "face" | "touch" | "windows" | "android";

/** What this device calls it, if it has it. */
export async function bioHere(): Promise<Bio | null> {
  try {
    if (!(await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable())) return null;
  } catch {
    return null;
  }
  const { userAgent } = navigator;
  if (/Android/.test(userAgent)) return "android";
  if (/Windows/.test(userAgent)) return "windows";
  // iPhones without a home button are more than twice as tall as they are wide
  const long = Math.max(screen.width, screen.height) / Math.min(screen.width, screen.height) > 2;
  if (/iPhone/.test(userAgent)) return long ? "face" : "touch";
  return /Mac|iPad/.test(userAgent) ? "touch" : null;
}

/** The phone says it has checked who is there, not only that someone was. */
const checked = (data: ArrayBuffer): boolean => (new Uint8Array(data)[32] & 4) !== 0;

/** Asks the phone to make one. Resolves with its name, or null when they said no. */
export async function makeBio(): Promise<string | null> {
  try {
    const made = (await navigator.credentials.create({
      publicKey: {
        challenge: random(32),
        rp: { name: "dumpster" },
        user: { id: random(16), name: "dumpster lock", displayName: "dumpster lock" },
        pubKeyCredParams: [
          { type: "public-key", alg: -7 },
          { type: "public-key", alg: -257 },
        ],
        authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required" },
        timeout: 60_000,
      },
    })) as PublicKeyCredential | null;
    return made && toText(made.rawId);
  } catch {
    return null;
  }
}

let asking: AbortController | undefined;

/** Shows Face ID or whatever this phone has. */
export async function askBio(id: string): Promise<boolean> {
  asking?.abort(); // one that never came up would keep this one away
  asking = new AbortController();
  try {
    const answer = (await navigator.credentials.get({
      signal: asking.signal,
      publicKey: {
        challenge: random(32),
        allowCredentials: [{ type: "public-key", id: toBytes(id), transports: ["internal"] }],
        userVerification: "required",
        timeout: 60_000,
      },
    })) as PublicKeyCredential | null;
    return !!answer && checked((answer.response as AuthenticatorAssertionResponse).authenticatorData);
  } catch {
    return false;
  }
}
