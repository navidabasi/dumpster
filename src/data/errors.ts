export type TroubleCode =
  | "wrong-password"
  | "email-in-use"
  | "bad-email"
  | "weak-password"
  | "popup-closed"
  | "popup-blocked"
  | "other-sign-in"
  | "disabled"
  | "too-many"
  | "offline"
  | "not-set-up"
  | "storage-full"
  | "refused"
  | "unknown";

/** Anything that went wrong while talking to the account, already sorted into something we can explain. */
export class Trouble extends Error {
  constructor(
    readonly code: TroubleCode,
    cause?: unknown,
  ) {
    super(code, { cause });
    this.name = "Trouble";
  }
}

/** Short, because on the sign-up page they get one line. */
const WORDS: Record<TroubleCode, string> = {
  "wrong-password": "that email and password don't match.",
  "email-in-use": "that email has an account. sign in instead.",
  "bad-email": "that email doesn't look right.",
  "weak-password": "at least 8 characters for the password.",
  "popup-closed": "the google window closed. try again?",
  "popup-blocked": "google's window was blocked. allow pop-ups.",
  "other-sign-in": "that email signs in another way.",
  disabled: "this account is switched off.",
  "too-many": "too many tries. wait a few minutes.",
  offline: "you're offline. try again in a moment.",
  "not-set-up": "this way in isn't set up yet.",
  "storage-full": "there's no room left to save that.",
  refused: "that didn't save. try again in a moment.",
  unknown: "something went wrong. try again.",
};

export const codeOf = (error: unknown): TroubleCode => (error instanceof Trouble ? error.code : "unknown");
export const wordsFor = (error: unknown): string => WORDS[codeOf(error)];
