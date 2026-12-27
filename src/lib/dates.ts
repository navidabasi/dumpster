/** "2026-12-24" for a local date. Dumps are filed by local day, never by UTC. */
export function isoDay(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${String(date.getDate()).padStart(2, "0")}`;
}

export const today = (): string => isoDay(new Date());

export function fromIso(iso: string): Date {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(year, month - 1, day);
}

export const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

export const isIsoDay = (value: string): boolean =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) && isoDay(fromIso(value)) === value;

/** How a language divides the year. Months count from 0; `first` also takes months before or after the year. */
export type Calendar = {
  split: (date: Date) => [year: number, month: number, day: number];
  first: (year: number, month: number) => Date;
};

export const GREGORIAN: Calendar = {
  split: (date) => [date.getFullYear(), date.getMonth(), date.getDate()],
  first: (year, month) => new Date(year, month, 1),
};

let persian: Intl.DateTimeFormat | undefined;

/** The solar calendar of Iran and Afghanistan. The browser knows it one way only, so `first` guesses and corrects. */
export const PERSIAN: Calendar = {
  split(date) {
    persian ??= new Intl.DateTimeFormat("en-u-ca-persian-nu-latn", {
      year: "numeric",
      month: "numeric",
      day: "numeric",
    });
    const part = (type: string) => parseInt(parts.find((other) => other.type === type)?.value ?? "", 10);
    const parts = persian.formatToParts(date);
    return [part("year"), part("month") - 1, part("day")];
  },
  first(year, month) {
    const y = year + Math.floor(month / 12);
    const m = month - 12 * Math.floor(month / 12);
    // the year starts around march 21; six months of 31 days, then months of 30. aim at about the sixth
    const guess = new Date(y + 621, 2, 26 + m * 30 + Math.min(m, 6));
    guess.setDate(guess.getDate() - PERSIAN.split(guess)[2] + 1);
    return guess;
  },
};

/** The first day of a month and of the next one, to compare a dump's date with. */
export const monthSpan = (calendar: Calendar, year: number, month: number): [from: string, until: string] => [
  isoDay(calendar.first(year, month)),
  isoDay(calendar.first(year, month + 1)),
];
