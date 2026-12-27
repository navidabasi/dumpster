/** What is wrong with a password, before anyone looks whether it has leaked. The phone and the server ask the same. */
export type Weakness = "weak-password" | "long-password" | "simple-password" | "own-password";

export const MIN_PASSWORD = 10;
/** Supabase reads no further than this many bytes. */
const MAX_BYTES = 72;

export function weakness(password: string, email = ""): Weakness | null {
  const signs = [...password];
  if (signs.length < MIN_PASSWORD) return "weak-password";
  if (new TextEncoder().encode(password).length > MAX_BYTES) return "long-password";
  // aaaaaaaaaa, abcdefghij, 9876543210: the next sign is the same one, or a neighbour
  const easy = signs.filter((sign, k) => k > 0 && Math.abs(sign.codePointAt(0)! - signs[k - 1].codePointAt(0)!) <= 1);
  if (new Set(signs).size < 5 || easy.length > signs.length / 2) return "simple-password";
  // what is left without the words anyone would try first
  const known = ["dumpster", ...email.toLowerCase().split(/[@.+_-]/)].filter((word) => word.length > 2);
  const rest = known.reduce((left, word) => left.replaceAll(word, ""), password.toLowerCase());
  return [...rest].length < 6 ? "own-password" : null;
}
