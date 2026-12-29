import type { ExecutionContext, R2Bucket } from "@cloudflare/workers-types";
import type { JWTVerifyGetKey } from "jose";
import { weakness } from "../src/lib/password.ts";
import { bellFrom, type Bell } from "./bell.ts";
import { hasLeaked } from "./leaked.ts";
import {
  ask,
  cookie,
  forget,
  keep,
  type Knob,
  readCookie,
  Refusal,
  type Supabase,
  type Tokens,
  whoIs,
  type Who,
} from "./supabase.ts";

// The only address a phone talks to about accounts and dumps: /api/*

export type ApiEnv = Supabase & {
  FILES: R2Bucket;
  /** Set once Google is allowed to say who someone is; without it the button says so. */
  GOOGLE_CLIENT_ID?: string;
  /** How often one internet address, one email, one account may ask. Many people in Iran share an address. */
  ADDRESS: Knob;
  EMAIL: Knob;
  ACCOUNT: Knob;
  /** See objects.ts. */
  COUNTER: Places<{ take(most: number, seconds: number): Promise<boolean>; giveBack(): Promise<void> }>;
  BELLS: Places<{
    put(bell: Bell): Promise<void>;
    drop(endpoint?: string): Promise<void>;
    closing(folder: string): Promise<void>;
    here(wrote: number): Promise<void>;
  }>;
  PUSH_KEY?: string;
};
type Places<T> = { getByName(name: string): T };

const say = (status: number, what: unknown, cookies: string[] = []): Response => {
  const headers = new Headers({
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  for (const each of cookies) headers.append("Set-Cookie", each);
  return new Response(JSON.stringify(what), { status, headers });
};

const MAX_ASKED = 1024 * 1024;

async function read(request: Request): Promise<Record<string, unknown>> {
  if (Number(request.headers.get("Content-Length")) > MAX_ASKED) throw new Refusal(413, "refused");
  const asked: unknown = await request.json().catch(() => null);
  if (typeof asked !== "object" || asked === null) throw new Refusal(400, "refused");
  return asked as Record<string, unknown>;
}

async function slowDown(knob: Knob, key: string): Promise<void> {
  if (!(await knob.limit({ key })).success) throw new Refusal(429, "too-many");
}

type Limit = [what: string, most: number, minutes: number];

/** Counts a try. If there were too many already, it isn't even tried. Resolves with a way to take it back. */
async function tryOnce(env: ApiEnv, limits: Limit[]): Promise<() => Promise<void>> {
  const taken: string[] = [];
  const giveBack = async () => void (await Promise.all(taken.map((what) => env.COUNTER.getByName(what).giveBack())));
  for (const [what, most, minutes] of limits) {
    if (await env.COUNTER.getByName(what).take(most, minutes * 60)) taken.push(what);
    else {
      await giveBack();
      throw new Refusal(429, "too-many");
    }
  }
  return giveBack;
}

const addressOf = (request: Request): string => request.headers.get("CF-Connecting-IP") ?? "";

/**
 * Wrong passwords. Few for one email from one place, so guessing gets nowhere; more for that email from everywhere,
 * so nobody can lock someone out just by typing their email wrong a few times; and many from one address, because in
 * Iran a whole neighbourhood can share one.
 */
const guesses = (email: string, address: string): Limit[] => [
  [`password ${email} ${address}`, 5, 15],
  [`password ${email}`, 20, 15],
  [`password ${address}`, 60, 15],
];

/** Only for a password that is being chosen: whoever has a weak one already can still get in. */
async function mustBeGood(password: string, email = ""): Promise<void> {
  const weak = weakness(password, email);
  if (weak) throw new Refusal(400, weak);
  if (await hasLeaked(password)) throw new Refusal(400, "leaked-password");
}

/** Supabase's words for what is wrong, in ours. */
const CODES: Record<string, string> = {
  invalid_credentials: "wrong-password",
  user_not_found: "wrong-password",
  user_already_exists: "email-in-use",
  email_exists: "email-in-use",
  email_address_invalid: "bad-email",
  validation_failed: "bad-email",
  weak_password: "weak-password",
  same_password: "same-password",
  email_not_confirmed: "confirm",
  over_request_rate_limit: "too-many",
  over_email_send_rate_limit: "too-many",
  signup_disabled: "not-set-up",
  email_address_not_authorized: "not-set-up",
  email_provider_disabled: "not-set-up",
  provider_disabled: "not-set-up",
  user_banned: "disabled",
  otp_expired: "old-link",
};

async function refused(answer: Response): Promise<Refusal> {
  const { error_code } = (await answer.json().catch(() => ({}))) as { error_code?: string };
  const code = CODES[error_code ?? ""];
  if (!code) console.warn(`dumpster: Supabase answered ${answer.status} ${error_code}`);
  return new Refusal(answer.status === 429 ? 429 : 400, answer.status === 429 ? "too-many" : (code ?? "unknown"));
}

const words = (value: unknown, longest: number): string =>
  typeof value === "string" && value.length <= longest ? value : "";

async function enter(request: Request, env: ApiEnv, isNew: boolean): Promise<Response> {
  const asked = await read(request);
  const email = words(asked.email, 254).trim().toLowerCase();
  const password = words(asked.password, 200);
  const address = addressOf(request);
  await slowDown(env.ADDRESS, address);
  await slowDown(env.EMAIL, email);
  if (isNew) {
    await mustBeGood(password, email);
    await tryOnce(env, [[`new ${address}`, 30, 60]]);
  }
  const answer = isNew
    ? await ask(env, "/auth/v1/signup", { email, password })
    : await signIn(env, email, password, address);
  if (!answer.ok) throw await refused(answer);
  const tokens = (await answer.json()) as Partial<Tokens>;
  // they have to press the link in an email first
  if (!tokens.access_token || !tokens.refresh_token) throw new Refusal(403, "confirm");
  return say(200, { isNew }, keep(tokens as Tokens));
}

/** Only the wrong ones stay counted. */
async function signIn(env: ApiEnv, email: string, password: string, address: string): Promise<Response> {
  const giveBack = await tryOnce(env, guesses(email, address));
  const answer = await ask(env, "/auth/v1/token?grant_type=password", { email, password }).catch(async (error) => {
    await giveBack();
    throw error;
  });
  if (answer.ok) await giveBack();
  return answer;
}

async function reset(request: Request, env: ApiEnv): Promise<Response> {
  const email = words((await read(request)).email, 254)
    .trim()
    .toLowerCase();
  const address = addressOf(request);
  await slowDown(env.ADDRESS, address);
  await tryOnce(env, [
    [`reset ${email}`, 3, 60],
    [`reset ${address}`, 20, 60],
  ]);
  const answer = await ask(env, "/auth/v1/recover", { email });
  // whether this email has an account is nobody's business
  if (!answer.ok && answer.status !== 400) throw await refused(answer);
  return say(200, {});
}

/** The links in our emails lead to the page, and the page comes here: to finish signing up, or with a new password. */
async function link(request: Request, env: ApiEnv): Promise<Response> {
  const asked = await read(request);
  const password = words(asked.password, 200);
  const forgot = asked.password !== undefined;
  await slowDown(env.ADDRESS, addressOf(request));
  if (forgot) await mustBeGood(password);
  const type = forgot ? "recovery" : "email";
  const proof = await ask(env, "/auth/v1/verify", { type, token_hash: words(asked.link, 200) });
  if (!proof.ok) throw new Refusal(400, "old-link");
  const tokens = (await proof.json()) as Tokens;
  if (forgot) {
    const answer = await ask(env, "/auth/v1/user", { password }, tokens.access_token, "PUT");
    const why = answer.ok ? null : await refused(answer);
    // the one they had is as good as any
    if (why && why.code !== "same-password") throw why;
    // whoever knew the old password is out, on every other device
    await ask(env, "/auth/v1/logout?scope=others", {}, tokens.access_token);
  }
  return say(200, { isNew: !forgot }, keep(tokens));
}

/** Photos nothing uses any more. If this fails, the next question brings them up again. */
async function clear(paths: string[], env: ApiEnv, who: Who): Promise<void> {
  await env.FILES.delete(paths.slice(0, 1000));
  await ask(env, "/rest/v1/rpc/freed", { paths: paths.slice(0, 1000) }, who.token);
}

/** What the database would not do, in our words. */
async function dbRefused(answer: Response): Promise<Refusal> {
  const { code, message } = (await answer.json().catch(() => ({}))) as { code?: string; message?: string };
  // P0001 is ours: see the migrations
  if (code === "P0001" && message) return new Refusal(409, message);
  console.warn(`dumpster: the database answered ${answer.status} ${code}`);
  return answer.status === 429 ? new Refusal(429, "too-many") : new Refusal(400, "refused");
}

/** Asks the database for one thing, as this person or as nobody. */
async function call<T>(env: ApiEnv, name: string, what: Record<string, unknown>, who?: Who): Promise<T> {
  const answer = await ask(env, `/rest/v1/rpc/${name}`, what, who?.token);
  if (!answer.ok) throw await dbRefused(answer);
  return (await answer.json().catch(() => null)) as T;
}

type Shared = { folders: { id: string; name: string; closes: number | null; people: { uid: string }[] }[] };
type News = { free: string[]; shared: Shared | null } & Record<string, unknown>;

/** Somebody stopped sharing a folder: everybody else in it hears that there are two days left. */
async function tellThem(op: unknown, shared: Shared | null, env: ApiEnv, who: Who): Promise<void> {
  const { do: what, id } = (op ?? {}) as { do?: string; id?: string };
  const folder = shared?.folders.find((each) => each.id === id);
  if ((what !== "closeFolder" && what !== "dropFolder") || !folder?.closes) return;
  await tryOnce(env, [[`closing ${who.uid}`, 10, 24 * 60]]);
  const others = folder.people.filter(({ uid }) => uid !== who.uid);
  await Promise.all(others.map(({ uid }) => env.BELLS.getByName(uid).closing(folder.name)));
}

/**
 * They are here, or wrote something: the reminders go by that, see reminder() in bell.ts. An app that stays open
 * asks every two minutes; that is one visit.
 */
async function noteVisit(op: unknown, since: unknown, env: ApiEnv, who: Who): Promise<void> {
  const { do: what, createdAt } = (op ?? {}) as { do?: string; createdAt?: unknown };
  const wrote = what === "add" ? Math.min(Date.now(), Number(createdAt) || 0) : 0;
  const stillOpen = Date.now() - Date.parse(String(since)) < 60 * 60_000;
  if (wrote || !stillOpen) await env.BELLS.getByName(who.uid).here(wrote);
}

/** Does one thing if there is one to do, and tells everything that is new. */
async function sync(
  request: Request,
  env: ApiEnv,
  keys: JWTVerifyGetKey,
  context: Pick<ExecutionContext, "waitUntil">,
) {
  const { who, fresh } = await whoIs(request, env, keys);
  if (!who) return say(401, { code: "signed-out" }, fresh);
  try {
    await slowDown(env.ACCOUNT, who.uid);
    const { op = null, since = null, known = null, uid = who.uid } = await read(request);
    // somebody else signed in, in another tab: this is not for them
    if (uid !== who.uid) throw new Refusal(401, "signed-out");
    const { free, ...news } = await call<News>(env, "sync", { op, since, known }, who);
    context.waitUntil(tellThem(op, news.shared, env, who).catch(() => {}));
    context.waitUntil(noteVisit(op, since, env, who).catch(() => {}));
    if (free.length) context.waitUntil(clear(free, env, who).catch(() => {}));
    return say(
      200,
      { ...news, account: { uid: who.uid, email: who.email, name: who.name, password: who.password } },
      fresh,
    );
  } catch (error) {
    // the old cookie is used up either way
    if (error instanceof Refusal) return say(error.status, { code: error.code }, fresh);
    throw error;
  }
}

// ---- sharing

/** 160 random bits: nobody guesses that, however fast they try. */
const newCode = (): string =>
  btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(20))))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
const codeIn = (asked: Record<string, unknown>): string => words(asked.link, 40).replace(/[^\w-]/g, "");

async function fingerprint(code: string): Promise<string> {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(code));
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

type Seen = {
  body: string;
  date: string;
  theme: string | null;
  photos: { path: string; type: string; size: number }[];
};

/** For anybody with the link: the dump, and how many photos. Where those are kept has their writer's id in it. */
async function see(request: Request, env: ApiEnv): Promise<Response> {
  await slowDown(env.ADDRESS, `see ${addressOf(request)}`);
  const seen = await call<Seen | null>(env, "seen", { code: codeIn(await read(request)) });
  if (!seen) throw new Refusal(404, "gone");
  return say(200, { ...seen, photos: seen.photos.map(({ type, size }) => ({ type, size })) });
}

/** /files/seen/{code}/{k} */
export async function seenPhoto(request: Request, env: ApiEnv, code: string, k: number): Promise<Response> {
  try {
    await slowDown(env.ADDRESS, `photos ${addressOf(request)}`);
    const path = (await call<Seen | null>(env, "seen", { code }))?.photos[k]?.path;
    const file = path ? await env.FILES.get(path) : null;
    if (!file) return say(404, { code: "gone" });
    return new Response(file.body as unknown as ReadableStream, {
      headers: {
        "Content-Type": file.httpMetadata?.contentType ?? "application/octet-stream",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    if (error instanceof Refusal) return say(error.status, { code: error.code });
    throw error;
  }
}

/** What an invite says, before they sign in. */
async function invited(request: Request, env: ApiEnv): Promise<Response> {
  await slowDown(env.ADDRESS, `see ${addressOf(request)}`);
  const hash = await fingerprint(codeIn(await read(request)));
  const found = await call<Record<string, unknown> | null>(env, "invited", { hash });
  if (!found) throw new Refusal(404, "old-invite");
  return say(200, found);
}

type Asked = Record<string, unknown>;

/** What someone who is signed in can ask for besides sync(). */
const DEEDS: Record<string, (asked: Asked, env: ApiEnv, who: Who) => Promise<unknown>> = {
  async share({ dump, on }, env, who) {
    const code = on ? newCode() : null;
    return { link: await call<string | null>(env, "link", { dump: words(dump, 64), code }, who) };
  },
  async invite({ folder }, env, who) {
    const link = newCode();
    await call(env, "invite", { folder: words(folder, 64), hash: await fingerprint(link) }, who);
    return { link };
  },
  async join(asked, env, who) {
    await tryOnce(env, [[`join ${who.uid}`, 20, 60]]);
    return { folder: await call<string>(env, "join_folder", { hash: await fingerprint(codeIn(asked)) }, who) };
  },
  async bell({ drop, ...asked }, env, who) {
    const place = env.BELLS.getByName(who.uid);
    if (typeof drop === "string") {
      if (drop) await place.drop(drop);
      return {};
    }
    const bell = bellFrom(asked);
    if (!bell) throw new Refusal(400, "refused");
    await place.put(bell);
    return {};
  },
};

async function deed(request: Request, env: ApiEnv, keys: JWTVerifyGetKey, name: string): Promise<Response> {
  const { who, fresh } = await whoIs(request, env, keys);
  if (!who) return say(401, { code: "signed-out" }, fresh);
  try {
    await slowDown(env.ACCOUNT, who.uid);
    return say(200, await DEEDS[name](await read(request), env, who), fresh);
  } catch (error) {
    if (error instanceof Refusal) return say(error.status, { code: error.code }, fresh);
    throw error;
  }
}

// ---- deleting an account

/**
 * Asks for the password again: whoever finds a phone lying open must not be able to do this. Someone who came in
 * with Google has none, and signs in with Google again just before; the database looks at when that was.
 */
async function goodbye(request: Request, env: ApiEnv, keys: JWTVerifyGetKey): Promise<Response> {
  const { who, fresh } = await whoIs(request, env, keys);
  if (!who) return say(401, { code: "signed-out" }, fresh);
  try {
    const password = words((await read(request)).password, 200);
    if (!password && who.password) throw new Refusal(400, "wrong-password");
    let sure = who;
    if (password) {
      const answer = await signIn(env, who.email, password, addressOf(request));
      if (!answer.ok) throw await refused(answer);
      sure = { ...who, token: ((await answer.json()) as Tokens).access_token };
    }
    await call(env, "delete_me", {}, sure);
    // nobody can reach these any more; now they go too
    for (let more = true; more;) {
      const page = await env.FILES.list({ prefix: `users/${who.uid}/` });
      if (page.objects.length) await env.FILES.delete(page.objects.map(({ key }) => key));
      more = page.truncated;
    }
    await env.BELLS.getByName(who.uid).drop();
    return say(200, {}, forget());
  } catch (error) {
    if (error instanceof Refusal) return say(error.status, { code: error.code }, fresh);
    throw error;
  }
}

// ---- Google. It only ever tells us who someone is, through their own browser; nothing here needs a secret of ours.

const GOOGLE = "__Host-google";
const random = () => crypto.randomUUID().replaceAll("-", "") + crypto.randomUUID().replaceAll("-", "");
const to = (place: string, cookies: string[] = []): Response => {
  const headers = new Headers({ Location: place, "Cache-Control": "no-store" });
  for (const each of cookies) headers.append("Set-Cookie", each);
  return new Response(null, { status: 303, headers });
};

async function toGoogle(url: URL, env: ApiEnv): Promise<Response> {
  if (!env.GOOGLE_CLIENT_ID) return to("/?in=not-set-up");
  const [state, nonce] = [random(), random()];
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(nonce));
  const hashed = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  const google = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  google.search = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: `${url.origin}/api/google/back`,
    response_type: "id_token",
    response_mode: "form_post",
    scope: "openid email profile",
    prompt: "select_account",
    hl: url.searchParams.get("lang") === "fa" ? "fa" : "en",
    nonce: hashed,
    state,
  }).toString();
  // Google sends them back with a form, which is another site asking: only SameSite=None comes along
  return to(google.toString(), [cookie(GOOGLE, `${state}~${nonce}`, 600, "None")]);
}

async function backFromGoogle(request: Request, env: ApiEnv): Promise<Response> {
  const done = cookie(GOOGLE, "", 0, "None");
  const form = new URLSearchParams(await request.text());
  const [state, nonce] = readCookie(request, GOOGLE)?.split("~") ?? [];
  if (form.get("error") === "access_denied") return to("/?in=popup-closed", [done]);
  // a sign-in that did not start here
  if (!state || form.get("state") !== state) return to("/?in=unknown", [done]);
  try {
    const answer = await ask(env, "/auth/v1/token?grant_type=id_token", {
      provider: "google",
      id_token: form.get("id_token"),
      nonce,
    });
    if (!answer.ok) throw await refused(answer);
    const tokens = (await answer.json()) as Tokens & { user?: { created_at?: string } };
    const isNew = Date.now() - Date.parse(tokens.user?.created_at ?? "") < 60_000;
    return to(isNew ? "/?in=new" : "/?in=back", [done, ...keep(tokens)]);
  } catch (error) {
    return to(`/?in=${error instanceof Refusal ? error.code : "unknown"}`, [done]);
  }
}

async function signOut(request: Request, env: ApiEnv, keys: JWTVerifyGetKey): Promise<Response> {
  const { who } = await whoIs(request, env, keys);
  if (who) await ask(env, "/auth/v1/logout?scope=local", {}, who.token);
  return say(200, {}, forget());
}

/** Another website can make a browser send things here, but not without saying where they come from. */
const fromOurPage = (request: Request, url: URL): boolean => request.headers.get("Origin") === url.origin;

export async function api(
  request: Request,
  env: ApiEnv,
  keys: JWTVerifyGetKey,
  context: Pick<ExecutionContext, "waitUntil">,
): Promise<Response> {
  const url = new URL(request.url);
  try {
    if (request.method === "GET" && url.pathname === "/api/google") return await toGoogle(url, env);
    if (request.method === "GET" && url.pathname === "/api/bell") return say(200, { key: env.PUSH_KEY ?? null });
    if (request.method !== "POST") return say(405, { code: "refused" });
    if (url.pathname === "/api/google/back") return await backFromGoogle(request, env);
    if (!fromOurPage(request, url)) return say(403, { code: "refused" });
    switch (url.pathname) {
      case "/api/sync":
        return await sync(request, env, keys, context);
      case "/api/sign-up":
        return await enter(request, env, true);
      case "/api/sign-in":
        return await enter(request, env, false);
      case "/api/sign-out":
        return await signOut(request, env, keys);
      case "/api/reset":
        return await reset(request, env);
      case "/api/link":
        return await link(request, env);
      case "/api/see":
        return await see(request, env);
      case "/api/invited":
        return await invited(request, env);
      case "/api/goodbye":
        return await goodbye(request, env, keys);
      case "/api/share":
      case "/api/invite":
      case "/api/join":
      case "/api/bell":
        return await deed(request, env, keys, url.pathname.slice("/api/".length));
    }
    return say(404, { code: "refused" });
  } catch (error) {
    if (error instanceof Refusal) return say(error.status, { code: error.code });
    console.error("dumpster:", error);
    return say(500, { code: "unknown" });
  }
}
