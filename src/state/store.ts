import { useSyncExternalStore } from "react";
import type { TroubleCode } from "@/data/errors";
import type { Held } from "@/data/outbox";
import type { Account, Dump, Folder, Invited, Person, Photo, PhotoFile, Profile } from "@/data/types";
import { isoDay } from "@/lib/dates";
import type { IconName } from "@/lib/icons";
import { DEFAULT_THEME, type ThemeName } from "@/lib/themes";
import { type Lang, LANGS } from "@/words";

export type View = "write" | "timeline" | "month";
/** What the card at the bottom edge holds. "looks" is choosing a theme; "hint" is the menu, showing someone new where the themes are. */
export type Sheet =
  | "menu"
  | "hint"
  | "looks"
  | "search"
  | "profile"
  | "folder"
  | "confirm"
  | "home"
  | "settings"
  | "code"
  | "goodbye"
  | "link"
  | "people"
  | "person"
  | "join"
  | "closing";

/** A question before something is thrown away. */
export type Ask = {
  title: string;
  body: string;
  label: string;
  yes: () => void;
  /** The way out. "keep it" when nothing is said. */
  no?: string;
  /** On the button that does it. A bin when nothing is said. */
  icon?: IconName;
  /** What it is about, shown in the card. */
  dump?: Dump;
  photo?: Photo;
  /** Where to go back to when they keep it. */
  back?: Sheet;
};

/** A photo picked but not saved, with an address to show it from. */
export type DraftPhoto = PhotoFile & { url: string };

/** Where on screen a photo was before it opened, as css lengths and a scale. */
export type FlyFrom = { x: string; y: string; scale: number };

export type State = {
  lang: Lang;
  theme: ThemeName;
  view: View;
  /** Which dump of the shown list is in the light. */
  i: number;
  /** Which way the last move went. */
  dir: 1 | -1;
  /** Goes up on every move, so the page knows to animate. */
  flip: number;
  /** null is everything, "fav" is favorites, anything else is a folder id. */
  sift: string | null;

  sheet: Sheet | null;
  ask: Ask | null;
  /** The dump or the folder that the link, people or closing card is about. */
  about: string | null;
  /** Who in that folder the person card is about. */
  whose: string | null;
  /** The invite they opened. */
  invite: ({ code: string } & Invited) | null;
  /** The calendar's own little pickers. */
  pop: "month" | "year" | null;
  /** The year the month picker is on. */
  pickY: number;
  query: string;
  notice: string;

  /** False until we know whether someone is signed in. */
  ready: boolean;
  account: Account | null;
  profile: Profile | null;
  /** False until the account's dumps have arrived. */
  loaded: boolean;
  dumps: Dump[];
  /** What others put in the folders they share. Never mixed with `dumps`, so nothing done to those can reach them. */
  theirs: Dump[];
  folders: Folder[];
  /** Dumps with something the account does not have yet, and why. By id. */
  held: Record<string, Held>;

  /** The lock on this device, if there is one, and whether Face ID or a fingerprint opens it too. */
  lock: { bio: boolean } | null;
  locked: boolean;
  /** Notifications are on; `at` is when to be reminded. */
  bell: { at: string | null } | null;
  /** This page is somebody's link: only that dump, or why it can't be seen. */
  visit: "opening" | "open" | TroubleCode | null;

  /** "new" is choosing a new password. */
  gate: "up" | "in" | "new" | null;
  /** What went wrong before the sign-up page opened. */
  gateTrouble: TroubleCode | null;
  /** On the way in: they come back from Google, or from the link in an email. */
  coming: boolean;
  /** The sign-up page is on its way out. */
  gone: boolean;
  /** A dump is waiting for them to sign up. */
  owe: boolean;
  /** Just signed in: the greeting is showing. */
  hello: { isNew: boolean } | null;

  /** A new account that has not chosen its theme yet. */
  picking: boolean;

  /** Which starting sentence the empty box shows, counted on past the end of the list. null until the app has started. */
  hint: number | null;
  text: string;
  draft: DraftPhoto[];
  draftFav: boolean;
  draftFolder: string | null;
  phase: "idle" | "melting" | "done";
  /** The dump that just landed. */
  fresh: string | null;

  /** The dump being edited in place. */
  edit: string | null;
  editText: string;
  editDate: string;
  /** The saved dump that photos are on their way to. */
  adding: string | null;

  /** What the folder dialog is choosing for: the draft, a dump id, or nothing. */
  filing: string | null;

  /** Year and month (from 0) the calendar shows, in the calendar of the language. */
  ym: readonly [number, number];
  pickDay: string;
  selecting: boolean;
  /** Ticked dump ids in the theatre themes, ticked days in the others. */
  chosen: Record<string, boolean>;

  /** The photo open in the viewer. */
  photo: number | null;
  zoomed: boolean;
  leaving: boolean;
  from: FlyFrom | null;
};

const now = new Date();

const initial: State = {
  lang: "en",
  theme: DEFAULT_THEME,
  view: "write",
  i: 0,
  dir: 1,
  flip: 0,
  sift: null,
  sheet: null,
  ask: null,
  about: null,
  whose: null,
  invite: null,
  pop: null,
  pickY: now.getFullYear(),
  query: "",
  notice: "",
  ready: false,
  account: null,
  profile: null,
  loaded: false,
  dumps: [],
  theirs: [],
  folders: [],
  held: {},
  lock: null,
  locked: false,
  bell: null,
  visit: null,
  gate: null,
  gateTrouble: null,
  coming: false,
  gone: false,
  owe: false,
  hello: null,
  picking: false,
  hint: null,
  text: "",
  draft: [],
  draftFav: false,
  draftFolder: null,
  phase: "idle",
  fresh: null,
  edit: null,
  editText: "",
  editDate: "",
  adding: null,
  filing: null,
  ym: [now.getFullYear(), now.getMonth()],
  pickDay: isoDay(now),
  selecting: false,
  chosen: {},
  photo: null,
  zoomed: false,
  leaving: false,
  from: null,
};

let state = initial;
const listeners = new Set<() => void>();

type Change = Partial<State> | ((now: State) => Partial<State>);

export const getState = (): State => state;

export function setState(change: Change): void {
  state = { ...state, ...(typeof change === "function" ? change(state) : change) };
  listeners.forEach((listener) => listener());
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Reads one piece of the state. `pick` must return something that is already in it, not build something new. */
export function useApp<T>(pick: (state: State) => T): T {
  return useSyncExternalStore(
    subscribe,
    () => pick(state),
    () => pick(initial),
  );
}

// ---- questions several parts ask

/** The dumps the timeline is showing, after the favorites or folder filter. */
export function shown({ sift, dumps, theirs }: Pick<State, "sift" | "dumps" | "theirs">): Dump[] {
  if (!sift) return dumps;
  if (sift === "fav") return dumps.filter((dump) => dump.fav);
  const inside = (dump: Dump) => dump.folderId === sift;
  const others = theirs.filter(inside);
  return others.length ? [...dumps.filter(inside), ...others].sort(newestFirst) : dumps.filter(inside);
}

export const newestFirst = (a: Dump, b: Dump): number =>
  a.date === b.date ? b.createdAt - a.createdAt : a.date < b.date ? 1 : -1;

/** Who wrote a dump, when that is somebody else. */
export const writerOf = (
  { folders }: Pick<State, "folders">,
  dump: Pick<Dump, "by" | "folderId">,
): Person | undefined =>
  dump.by === undefined
    ? undefined
    : folders.find(({ id }) => id === dump.folderId)?.people?.find(({ uid }) => uid === dump.by);

export const folderName = (folders: Folder[], id: string | null): string | null =>
  id ? (folders.find((folder) => folder.id === id)?.name ?? null) : null;

export const displayName = (s: Pick<State, "profile" | "account" | "lang">): string =>
  s.profile?.displayName || s.account?.name || LANGS[s.lang].words.you;
