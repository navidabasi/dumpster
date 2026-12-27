import { http } from "./http";
import type { Remote } from "./remote";

/** For working on the app and testing it: no server needed, see local.ts. */
const LOCAL = process.env.NEXT_PUBLIC_LOCAL_MODE === "1" || process.env.NODE_ENV === "development";

let local: Promise<Remote> | null = null;

/** That file can get lost on the way like any other. */
const load = (): Promise<Remote> =>
  import("./local").then(
    (m) => m.localRemote(),
    () => new Promise((again) => setTimeout(() => again(load()), 1000)),
  );

export const remote = (): Promise<Remote> => (LOCAL ? (local ??= load()) : Promise.resolve(http));
