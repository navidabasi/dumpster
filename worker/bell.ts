/** A phone's address at its maker's push service, and the keys only that phone can read with. */
export type Push = { endpoint: string; p256dh: string; auth: string };
export type Bell = {
  push: Push;
  /** "21:00", or null for no reminders. */
  at: string | null;
  zone: string;
  /** What it says, one of these each day. */
  lines: string[];
  /** What it says when a shared folder is closing, with {folder} where the name goes. */
  closing: string;
  /** What it says when they were away for long. Phones with an older version of the app have none. */
  away?: string;
};

/** Only the push services of the browsers there are: our server must not call just any address it is given. */
const SERVICES = /^https:\/\/([\w-]+\.)*(googleapis\.com|push\.apple\.com|mozilla\.com|notify\.windows\.com)\//;
const text = (value: unknown, longest: number): value is string =>
  typeof value === "string" && value.length > 0 && value.length <= longest;

/** What a phone sent, if that is a bell. */
export function bellFrom(asked: Record<string, unknown>): Bell | null {
  const { push, at, zone, lines, closing, away } = asked as Partial<Record<keyof Bell, unknown>>;
  const { endpoint, p256dh, auth } = (push ?? {}) as Partial<Push>;
  if (!text(endpoint, 1000) || !SERVICES.test(endpoint) || !text(p256dh, 100) || !text(auth, 40)) return null;
  if (at !== null && !(typeof at === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(at))) return null;
  if (!Array.isArray(lines) || !lines.length || lines.length > 40 || !lines.every((line) => text(line, 200)))
    return null;
  if (!text(closing, 300) || !text(zone, 60) || (away !== undefined && !text(away, 200))) return null;
  try {
    new Intl.DateTimeFormat("en", { timeZone: zone });
  } catch {
    return null;
  }
  return { push: { endpoint, p256dh, auth }, at, zone, lines, closing, ...(away ? { away } : {}) };
}

/** When it is `at` o'clock next in that part of the world, also on the day the clocks change there. */
export function nextTime(at: string, zone: string, after = Date.now()): number {
  const [hour, minute] = at.split(":").map(Number);
  const clock = new Intl.DateTimeFormat("en", { timeZone: zone, hour: "numeric", minute: "numeric", hourCycle: "h23" });
  const minutesAt = (time: number): number => {
    const part = Object.fromEntries(clock.formatToParts(time).map(({ type, value }) => [type, Number(value)]));
    return part.hour * 60 + part.minute;
  };
  const day = 24 * 60;
  const start = Math.ceil((after + 1) / 60_000) * 60_000;
  const left = (time: number): number => (hour * 60 + minute - minutesAt(time) + day) % day;
  const time = start + left(start) * 60_000;
  // an hour off, one way or the other, if the clocks change in between
  const off = left(time);
  return time + (off > day / 2 ? off - day : off) * 60_000;
}

/** Which day it is there, as a number. Swedes write it 2026-12-27. */
const dayAt = (zone: string, time: number): number =>
  Date.parse(new Intl.DateTimeFormat("sv", { timeZone: zone }).format(time)) / 86_400_000;

/** This many days without them, and every time it is that many again, it is about a favorite instead. */
const LONG = 7;

/**
 * What a bell says now, if anything: not before its time, and not on a day they wrote something. `wrote` and `here`
 * are when they last did, and when they last opened the app.
 */
export function reminder(
  { at, zone, lines, away }: Bell,
  { wrote = 0, here }: { wrote?: number; here?: number },
  now = Date.now(),
): string | null {
  // the alarm is for the earliest of them. a little late is still on time
  const due = at ? nextTime(at, zone, now - 15 * 60_000) : Infinity;
  if (due > now) return null;
  const today = dayAt(zone, due);
  if (dayAt(zone, wrote) === today) return null;
  const days = today - dayAt(zone, here ?? due);
  // "fav:" makes the phone open one when it is tapped, see scripts/sw.js
  if (away && days > 0 && days % LONG === 0) return `fav:${away}`;
  return lines[Math.floor(Math.random() * lines.length)];
}
