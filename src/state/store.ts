import { useSyncExternalStore } from "react";
import type { Account, Dump, Folder, Photo, PhotoFile, Profile } from "@/data/types";
import { isoDay } from "@/lib/dates";
import type { IconName } from "@/lib/icons";
import { DEFAULT_THEME, type ThemeName } from "@/lib/themes";

export type View = "write" | "timeline" | "month";
/** What the card at the bottom edge holds. "looks" is choosing a theme; "hint" is the menu, showing someone new where the themes are. */
export type Sheet = "menu" | "hint" | "looks" | "search" | "profile" | "folder" | "confirm" | "home";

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
  folders: Folder[];

  gate: "up" | "in" | null;
  /** The sign-up page is on its way out. */
  gone: boolean;
  /** A dump is waiting for them to sign up. */
  owe: boolean;
  /** Just signed in: the greeting is showing. */
  hello: { isNew: boolean } | null;

  /** A new account that has not chosen its theme yet. */
  picking: boolean;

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

  /** Year and month (from 0) the calendar shows. */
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
  theme: DEFAULT_THEME,
  view: "write",
  i: 0,
  dir: 1,
  flip: 0,
  sift: null,
  sheet: null,
  ask: null,
  pop: null,
  pickY: now.getFullYear(),
  query: "",
  notice: "",
  ready: false,
  account: null,
  profile: null,
  loaded: false,
  dumps: [],
  folders: [],
  gate: null,
  gone: false,
  owe: false,
  hello: null,
  picking: false,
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
export function shown({ sift, dumps }: Pick<State, "sift" | "dumps">): Dump[] {
  if (!sift) return dumps;
  return dumps.filter((dump) => (sift === "fav" ? dump.fav : dump.folderId === sift));
}

export const folderName = (folders: Folder[], id: string | null): string | null =>
  id ? (folders.find((folder) => folder.id === id)?.name ?? null) : null;

export const displayName = (s: Pick<State, "profile" | "account">): string =>
  s.profile?.displayName || s.account?.name || "you";
