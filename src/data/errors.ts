/** Everything that can go wrong with the account, sorted into things we can explain. worker/ uses the same names. */
const CODES = [
  "wrong-password",
  "email-in-use",
  "bad-email",
  "weak-password",
  "long-password",
  "simple-password",
  "own-password",
  "leaked-password",
  "popup-closed",
  "disabled",
  "confirm",
  "confirmed",
  "old-link",
  "old-invite",
  "own-invite",
  "folder-full",
  "sign-in-again",
  "gone",
  "too-many",
  "offline",
  "unreachable",
  "signed-out",
  "not-set-up",
  "storage-full",
  "photos-missing",
  "busy",
  "refused",
  "unknown",
] as const;
export type TroubleCode = (typeof CODES)[number];

export const isTrouble = (code: unknown): code is TroubleCode => CODES.includes(code as TroubleCode);

export class Trouble extends Error {
  constructor(
    readonly code: TroubleCode,
    cause?: unknown,
  ) {
    super(code, { cause });
    this.name = "Trouble";
  }
}

export const codeOf = (error: unknown): TroubleCode => (error instanceof Trouble ? error.code : "unknown");
