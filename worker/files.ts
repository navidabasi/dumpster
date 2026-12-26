import type { R2Bucket } from "@cloudflare/workers-types";
import { errors, jwtVerify, type JWTVerifyGetKey } from "jose";

// Photos and faces. Only their owner can fetch, add or delete them; nobody can list or replace them.

const MB = 1024 * 1024;
const TYPES = ["image/jpeg", "image/png", "image/webp"];
/** users/{uid}/dumps/{dumpId}/{file} or users/{uid}/avatar/{file} */
const PLACE = /^\/files\/(users\/([\w-]{1,128})\/(?:dumps\/[\w-]{1,128}|(avatar))\/[\w.-]{1,200})$/;

/** Cloudflare gives 10 GB away and charges for more, so uploads stop before that. */
const ROOM = 9e9;
const COUNT_AGAIN = 10 * 60 * 1000;
let used = { bytes: 0, until: 0 };

// shortcut: counts every file, which is fine up to a few thousand photos. Keep a running total in
// a D1 database once uploads start failing with Cloudflare's error 1102 (too much work).
async function isFull(bucket: R2Bucket, more: number): Promise<boolean> {
  if (Date.now() > used.until) {
    let bytes = 0;
    let cursor: string | undefined;
    do {
      const page = await bucket.list({ cursor });
      for (const file of page.objects) bytes += file.size;
      cursor = page.truncated ? page.cursor : undefined;
    } while (cursor);
    used = { bytes, until: Date.now() + COUNT_AGAIN };
  }
  return used.bytes + more > ROOM;
}

/** Whose Firebase sign-in this is, or null if it is nobody's. */
async function whoIs(request: Request, projectId: string, keys: JWTVerifyGetKey): Promise<string | null> {
  const token = request.headers.get("Authorization")?.match(/^Bearer (\S+)$/)?.[1];
  // without a project there is nothing to check against, and an empty audience would not be checked at all
  if (!token || !projectId) return null;
  try {
    const { payload } = await jwtVerify(token, keys, {
      algorithms: ["RS256"],
      issuer: `https://securetoken.google.com/${projectId}`,
      audience: projectId,
      requiredClaims: ["sub", "exp"],
    });
    return payload.sub || null;
  } catch (error) {
    if (error instanceof errors.JOSEError && !(error instanceof errors.JWKSTimeout)) return null;
    throw error;
  }
}

const say = (status: number, words: string): Response =>
  new Response(words, { status, headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });

export async function files(
  request: Request,
  bucket: R2Bucket,
  projectId: string,
  keys: JWTVerifyGetKey,
): Promise<Response> {
  const [, path, owner, avatar] = new URL(request.url).pathname.match(PLACE) ?? [];
  if (!path) return say(404, "no such place");
  const uid = await whoIs(request, projectId, keys);
  if (!uid) return say(401, "sign in first");
  if (uid !== owner) return say(403, "not yours");

  if (request.method === "GET") {
    const file = await bucket.get(path);
    if (!file) return say(404, "not here");
    return new Response(file.body as unknown as ReadableStream, {
      headers: {
        "Content-Type": file.httpMetadata?.contentType ?? "application/octet-stream",
        "Cache-Control": "private, max-age=604800, immutable",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  if (request.method === "PUT") {
    const type = request.headers.get("Content-Type") ?? "";
    const limit = (avatar ? 5 : 8) * MB;
    const size = Number(request.headers.get("Content-Length"));
    if (!TYPES.includes(type)) return say(415, "only jpeg, png and webp");
    if (!(size > 0)) return say(411, "how big is it?");
    if (size > limit) return say(413, "too big");
    if (await isFull(bucket, size)) return say(507, "no room left");
    const body = await request.arrayBuffer();
    if (!body.byteLength || body.byteLength > limit) return say(413, "too big, or empty");
    const saved = await bucket.put(path, body, {
      httpMetadata: { contentType: type },
      onlyIf: { etagDoesNotMatch: "*" },
    });
    if (!saved) return say(409, "already there");
    used.bytes += body.byteLength;
    return say(201, "saved");
  }

  if (request.method === "DELETE") {
    await bucket.delete(path);
    return new Response(null, { status: 204 });
  }

  return say(405, "GET, PUT or DELETE");
}
