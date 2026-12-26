/** One line, shortened with dots. */
export function cut(text: string, length: number): string {
  const line = text.replace(/\s+/g, " ");
  return line.length > length ? `${line.slice(0, length - 3).trimEnd()}...` : line;
}

/** The part of a dump that has these words in it: what comes before them, the words, and what comes after. */
export function around(body: string, words: string, length: number): [before: string, words: string, after: string] {
  const line = body.replace(/\s+/g, " ");
  const at = line.toLowerCase().indexOf(words);
  if (at < 0) return [cut(line, length), "", ""];
  // starts at the beginning of a word, a little before
  const from = at > 40 ? Math.min(at, line.indexOf(" ", at - 40) + 1) : 0;
  const end = at + words.length;
  return [(from ? "..." : "") + line.slice(from, at), line.slice(at, end), cut(line.slice(end), length - 40)];
}

export const plural = (count: number, word: string): string => `${count} ${word}${count === 1 ? "" : "s"}`;

/** Longer dumps are set smaller. Used by spotlight, lights on, wax and landfill. */
export function blobSize(length: number, big: boolean): string {
  if (length < 60) return `clamp(29px, ${big ? 4.2 : 3.3}cqi, ${big ? 58 : 46}px)`;
  if (length < 135) return `clamp(25px, ${big ? 3.1 : 2.65}cqi, ${big ? 43 : 38}px)`;
  if (length < 260) return `clamp(20px, ${big ? 2.3 : 1.85}cqi, ${big ? 33 : 26}px)`;
  return "clamp(17px, 1.5cqi, 21px)";
}

/** The same idea for in the light (big) and prints. */
export function penSize(length: number, big: boolean): string {
  const scale = big ? 1.12 : 1;
  const [min, fluid, max] =
    length < 60 ? [25, 2.45, 34] : length < 135 ? [22, 2.05, 28] : length < 280 ? [19, 1.7, 23] : [17, 1.4, 19];
  return `clamp(${min}px, ${(fluid * scale).toFixed(2)}cqi, ${Math.round(max * scale)}px)`;
}

/** A first name to greet someone with, from whatever the account knows. */
export function nameFrom(displayName: string | null | undefined, email: string): string {
  const given = displayName?.trim();
  if (given) return given;
  const local = email.split("@")[0] ?? "";
  return (
    local
      .split(/[^\p{L}]+/u)
      .find((part) => part.length > 1)
      ?.toLowerCase() ??
    (local || "you")
  );
}
