import type { Backend } from "./backend";
import { connection } from "./config";

let loading: Promise<Backend> | null = null;

/** Loads only the side we use, after the page is already on screen. */
export function backend(): Promise<Backend> {
  loading ??=
    connection === "firebase"
      ? import("./firebase").then((m) => m.firebaseBackend())
      : import("./local").then((m) => m.localBackend());
  return loading;
}
