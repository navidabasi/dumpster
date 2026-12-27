import type { ExecutionContext } from "@cloudflare/workers-types";
import { createRemoteJWKSet, type JWTVerifyGetKey } from "jose";
import { api, type ApiEnv, seenPhoto } from "./api.ts";
import { files } from "./files.ts";
import { Refusal, whoIs } from "./supabase.ts";

export { Bells, Counter } from "./objects.ts";

type Env = ApiEnv & { ASSETS: { fetch: typeof fetch } };

/** Supabase's public keys, which prove that a sign-in came from there. */
let keys: JWTVerifyGetKey | undefined;

/**
 * Nothing in the site has this address. Never kept: a page that asks for a new version's files a moment
 * before they are everywhere would otherwise remember them as missing for a year (see public/_headers).
 */
async function missing(request: Request, env: Env): Promise<Response> {
  const page = await env.ASSETS.fetch(new URL("/404", request.url));
  const headers = new Headers(page.headers);
  headers.set("Cache-Control", "no-store");
  headers.delete("ETag");
  return new Response(request.method === "HEAD" ? null : page.body, { status: 404, headers });
}

async function photos(request: Request, env: Env, trust: JWTVerifyGetKey): Promise<Response> {
  let fresh: string[] | undefined;
  let answer: Response;
  try {
    const asked = await whoIs(request, env, trust);
    fresh = asked.fresh;
    answer = await files(request, env, asked.who);
  } catch (error) {
    if (!(error instanceof Refusal)) throw error;
    answer = Response.json({ code: error.code }, { status: error.status, headers: { "Cache-Control": "no-store" } });
  }
  for (const each of fresh ?? []) answer.headers.append("Set-Cookie", each);
  return answer;
}

const worker = {
  // every address that is a file is answered before it gets here
  async fetch(request: Request, env: Env, context: ExecutionContext): Promise<Response> {
    const { pathname } = new URL(request.url);
    keys ??= createRemoteJWKSet(new URL(`${env.SUPABASE_URL}/auth/v1/.well-known/jwks.json`));
    if (pathname.startsWith("/api/")) return api(request, env, keys, context);
    const [, code, k] = /^\/files\/seen\/([\w-]{27})\/([0-4])$/.exec(pathname) ?? [];
    if (code && request.method === "GET") return seenPhoto(request, env, code, Number(k));
    if (pathname.startsWith("/files/")) return photos(request, env, keys);
    return missing(request, env);
  },
};
export default worker;
