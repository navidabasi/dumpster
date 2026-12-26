import type { FirebaseOptions } from "firebase/app";
import { clean } from "./clean";

// Next.js copies these into the page at build time, so each one has to be written out in full.
const keys = {
  apiKey: clean(process.env.NEXT_PUBLIC_FIREBASE_API_KEY),
  authDomain: clean(process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN),
  projectId: clean(process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID),
  appId: clean(process.env.NEXT_PUBLIC_FIREBASE_APP_ID),
};

const complete = Object.values(keys).every(Boolean);

export const firebaseOptions: FirebaseOptions | null = complete ? keys : null;

/** "none" means a real build that was never given its keys: we say so instead of pretending. */
export const connection: "firebase" | "local" | "none" =
  process.env.NEXT_PUBLIC_LOCAL_MODE === "1"
    ? "local"
    : complete
      ? "firebase"
      : process.env.NODE_ENV === "development"
        ? "local"
        : "none";
