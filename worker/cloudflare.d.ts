/** The little we use of it. The full types would replace the browser's own everywhere else in this project. */
declare module "cloudflare:workers" {
  export class DurableObject<Env = unknown> {
    protected ctx: { storage: import("@cloudflare/workers-types").DurableObjectStorage };
    protected env: Env;
  }
}
