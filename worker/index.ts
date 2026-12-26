import type { R2Bucket } from "@cloudflare/workers-types";
import { createRemoteJWKSet } from "jose";
import projectId from "../out/project.txt";
import { files } from "./files";

/** Google's public keys, which prove that a sign-in came from Firebase. */
const keys = createRemoteJWKSet(
  new URL("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com"),
);

type Env = { ASSETS: { fetch: typeof fetch }; FILES: R2Bucket };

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

const worker = {
  // every address that is a file is answered before it gets here
  fetch: (request: Request, env: Env): Promise<Response> =>
    new URL(request.url).pathname.startsWith("/files/")
      ? files(request, env.FILES, projectId.trim(), keys)
      : missing(request, env),
};
export default worker;
