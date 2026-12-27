import type { R2Bucket } from "@cloudflare/workers-types";
import { isFine } from "../src/lib/photo-notes.ts";
import { ask, Refusal, type Supabase, type Who } from "./supabase.ts";

// Photos and faces. Only their owner can add them, and nobody can list or replace them. Whoever is in a shared folder
// can fetch the ones in there; the database decides (may_see). They are deleted when nothing uses them any more, see
// clear() in api.ts. The ones behind a link are in api.ts too.

const MB = 1024 * 1024;
const TYPES = ["image/jpeg", "image/png", "image/webp"];
/** users/{uid}/dumps/{dumpId}/{file} or users/{uid}/avatar/{file} */
const PLACE = /^\/files\/(users\/([\w-]{1,128})\/(?:dumps\/[\w-]{1,64}|(avatar))\/[\w.-]{1,200})$/;

/** Cloudflare gives 10 GB away and charges for more, so uploads stop before that. */
const ROOM = 9e9;
const COUNT_AGAIN = 10 * 60 * 1000;
let used = { bytes: 0, until: 0 };

// shortcut: counts every file, which is fine up to a few thousand photos. Add up public.files in the database
// instead once uploads start failing with Cloudflare's error 1102 (too much work).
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

const say = (status: number, code: string): Response =>
  new Response(JSON.stringify({ code }), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });

export async function files(request: Request, env: Supabase & { FILES: R2Bucket }, who: Who | null): Promise<Response> {
  const url = new URL(request.url);
  const bucket = env.FILES;
  const [, path, owner, avatar] = url.pathname.match(PLACE) ?? [];
  if (!path) return say(404, "refused");
  if (!who) return say(401, "signed-out");
  if (who.uid !== owner) {
    const may = request.method === "GET" && (await ask(env, "/rest/v1/rpc/may_see", { path }, who.token));
    if (!may || !may.ok || (await may.json()) !== true) return say(403, "refused");
  }

  if (request.method === "GET") {
    const file = await bucket.get(path);
    if (!file) return say(404, "gone");
    return new Response(file.body as unknown as ReadableStream, {
      headers: {
        "Content-Type": file.httpMetadata?.contentType ?? "application/octet-stream",
        // the app keeps its own copy, and wipes it when they sign out
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  if (request.method === "PUT") {
    if (request.headers.get("Origin") !== url.origin) return say(403, "refused");
    const type = request.headers.get("Content-Type") ?? "";
    const limit = (avatar ? 5 : 8) * MB;
    const size = Number(request.headers.get("Content-Length"));
    if (!TYPES.includes(type)) return say(415, "refused");
    if (!(size > 0)) return say(411, "refused");
    if (size > limit) return say(413, "refused");
    if (await isFull(bucket, size)) return say(507, "storage-full");
    const body = await request.arrayBuffer();
    if (!body.byteLength || body.byteLength > limit) return say(413, "refused");
    if (!isFine(new Uint8Array(body), type)) return say(415, "refused");
    const room = await ask(env, "/rest/v1/rpc/claim", { path, size: body.byteLength }, who.token);
    if (!room.ok) {
      const { code, message } = (await room.json().catch(() => ({}))) as { code?: string; message?: string };
      throw new Refusal(code === "P0001" ? 409 : 400, code === "P0001" && message ? message : "refused");
    }
    const saved = await bucket.put(path, body, {
      httpMetadata: { contentType: type },
      onlyIf: { etagDoesNotMatch: "*" },
    });
    // asked twice, because the first answer got lost
    if (saved) used.bytes += body.byteLength;
    return say(201, "saved");
  }

  return say(405, "refused");
}
