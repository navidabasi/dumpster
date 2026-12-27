import { errors, jwtVerify, type JWTVerifyGetKey } from "jose";

// Who is asking, and what the database says to them. The sign-in is in a cookie that no script can read, and
// every question goes to the database in that person's name, so its own rules (supabase/migrations) check it again.

export type Knob = { limit(what: { key: string }): Promise<{ success: boolean }> };
export type Supabase = { SUPABASE_URL: string; SUPABASE_KEY: string };
/** `password` is false for someone who only ever came in with Google. */
export type Who = { uid: string; email: string; name: string; password: boolean; token: string };
/** What goes back to the phone. `code` is one of src/data/errors.ts. */
export class Refusal extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

const COOKIE = "__Host-dumpster";
/** Says only that there is a sign-in, so the page knows to ask; see mightBeIn() in src/data/http.ts. */
const SIGN = "dumpster-in";
const LONG = 400 * 24 * 60 * 60;

export const cookie = (name: string, value: string, seconds: number, site: "Lax" | "None" = "Lax"): string =>
  `${name}=${value}; Path=/; Max-Age=${seconds}; Secure; HttpOnly; SameSite=${site}`;
export const readCookie = (request: Request, name: string): string | undefined =>
  request.headers
    .get("Cookie")
    ?.split("; ")
    .find((each) => each.startsWith(`${name}=`))
    ?.slice(name.length + 1);

export type Tokens = { access_token: string; refresh_token: string };
export const keep = ({ access_token, refresh_token }: Tokens): string[] => [
  cookie(COOKIE, `${access_token}~${refresh_token}`, LONG),
  `${SIGN}=1; Path=/; Max-Age=${LONG}; Secure; SameSite=Lax`,
];
export const forget = (): string[] => [cookie(COOKIE, "", 0), `${SIGN}=; Path=/; Max-Age=0; Secure; SameSite=Lax`];

/** Asks Supabase. Throws only when there is no answer at all, or one that says it is having trouble. */
export async function ask(
  env: Supabase,
  path: string,
  body: unknown,
  token?: string,
  method = "POST",
): Promise<Response> {
  const answer = await fetch(env.SUPABASE_URL + path, {
    method,
    headers: {
      apikey: env.SUPABASE_KEY,
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20_000),
  }).catch(() => null);
  if (!answer || answer.status >= 500) throw new Refusal(503, "unreachable");
  return answer;
}

async function believe(token: string, env: Supabase, keys: JWTVerifyGetKey): Promise<Who | null> {
  try {
    const { payload } = await jwtVerify(token, keys, {
      algorithms: ["ES256"],
      issuer: `${env.SUPABASE_URL}/auth/v1`,
      audience: "authenticated",
      requiredClaims: ["sub", "exp"],
      // one that runs out on the way to the database is no use
      currentDate: new Date(Date.now() + 60_000),
    });
    if (!payload.sub) return null;
    const { full_name, name } = (payload.user_metadata ?? {}) as { full_name?: string; name?: string };
    const { providers = ["email"] } = (payload.app_metadata ?? {}) as { providers?: string[] };
    return {
      uid: payload.sub,
      email: String(payload.email ?? ""),
      name: String(full_name ?? name ?? ""),
      password: providers.includes("email"),
      token,
    };
  } catch (error) {
    if (error instanceof errors.JWKSTimeout || !(error instanceof errors.JOSEError))
      throw new Refusal(503, "unreachable");
    return null;
  }
}

/** Whoever the cookie belongs to. A sign-in lasts an hour at a time; `fresh` is the cookie of the next hour. */
export async function whoIs(
  request: Request,
  env: Supabase,
  keys: JWTVerifyGetKey,
): Promise<{ who: Who | null; fresh?: string[] }> {
  const [access, refresh] = readCookie(request, COOKIE)?.split("~") ?? [];
  if (!access || !refresh) return { who: null };
  const who = await believe(access, env, keys);
  if (who) return { who };
  const answer = await ask(env, "/auth/v1/token?grant_type=refresh_token", { refresh_token: refresh });
  if (answer.status === 429) throw new Refusal(503, "unreachable");
  if (!answer.ok) return { who: null, fresh: forget() };
  const tokens = (await answer.json()) as Tokens;
  return { who: await believe(tokens.access_token, env, keys), fresh: keep(tokens) };
}
