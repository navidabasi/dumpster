import { Trouble, type TroubleCode } from "./errors";

const CODES: Record<number, TroubleCode> = { 401: "refused", 403: "refused", 507: "storage-full" };

/** Asks worker/files.ts, which keeps photos and faces in Cloudflare's R2. `token` proves who is asking. */
export async function askFiles(
  method: "GET" | "PUT" | "DELETE",
  path: string,
  token: string,
  blob?: Blob,
): Promise<Response> {
  const answer = await fetch(`/files/${path}`, {
    method,
    body: blob,
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(120_000),
  }).catch((error: unknown) => {
    throw new Trouble("offline", error);
  });
  if (answer.ok) return answer;
  // the page only says something short; whoever sets this up needs the real reason
  console.warn(`dumpster: ${method} /files answered ${answer.status}`);
  throw new Trouble(CODES[answer.status] ?? "unknown");
}
