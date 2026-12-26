import type { R2Bucket } from "@cloudflare/workers-types";
import { createRemoteJWKSet } from "jose";
import projectId from "../out/project.txt";
import { files } from "./files";

/** Google's public keys, which prove that a sign-in came from Firebase. */
const keys = createRemoteJWKSet(
  new URL("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com"),
);

type Env = { ASSETS: { fetch: typeof fetch }; FILES: R2Bucket };

const worker = {
  fetch: (request: Request, env: Env): Promise<Response> =>
    new URL(request.url).pathname.startsWith("/files/")
      ? files(request, env.FILES, projectId.trim(), keys)
      : env.ASSETS.fetch(request),
};
export default worker;
