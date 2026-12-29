import type { ThemeName } from "@/lib/themes";

export const MAX_PHOTOS = 5;
export const MAX_PHOTO_BYTES = 8 * 1024 * 1024;
export const MAX_AVATAR_BYTES = 5 * 1024 * 1024;
export const MAX_BODY = 100_000;
export const MAX_NAME = 60;
export const MAX_FOLDER_NAME = 32;

const EXTENSIONS: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
export const IMAGE_TYPES = Object.keys(EXTENSIONS);
export const extensionFor = (type: string): string => EXTENSIONS[type] ?? "jpg";

export type Photo = { path: string; type: string; size: number };

export type Dump = {
  id: string;
  body: string;
  /** The day it belongs to, YYYY-MM-DD. */
  date: string;
  createdAt: number;
  fav: boolean;
  /** Somebody else's folder has its owner in front: "owner/id". */
  folderId: string | null;
  photos: Photo[];
  /** Whoever has this sees the dump, see worker/api.ts. */
  link?: { code: string; since: number };
  /** Who wrote it, when that is somebody else. It can only be looked at. */
  by?: string;
};

/** Someone in a shared folder. The first one made it. */
export type Person = { uid: string; name: string | null; avatarPath: string | null };

export type Folder = {
  id: string;
  name: string;
  createdAt: number;
  /** Everybody in it, when it is shared. */
  people?: Person[];
  /** When it stops being shared, if that is on its way. */
  closes?: number | null;
};

export const isMine = (folder: { id: string }): boolean => !folder.id.includes("/");

/** The folders someone is in with others, and what those others put there. `mark` changes when any of it does. */
export type Shared = { mark: string; folders: Folder[]; dumps: Omit<Dump, "fav">[] };

export type Profile = { displayName: string; avatarPath: string | null; theme: ThemeName | null };

/** `password` is false for someone who only ever came in with Google. */
export type Account = { uid: string; email: string; name: string; password: boolean };

/** A photo that is not saved yet. */
export type PhotoFile = { id: string; type: string; size: number; blob: Blob };

export type AvatarChange = { kind: "keep" } | { kind: "remove" } | { kind: "set"; file: File };

/** One change to the account. Each can safely be sent twice; the database does the same with it, see save() there. */
export type Op =
  | ({ do: "add" } & Dump)
  | ({ do: "edit"; id: string } & Partial<Pick<Dump, "body" | "date" | "fav" | "folderId">>)
  | { do: "addPhotos"; id: string; photos: Photo[] }
  | { do: "dropPhoto"; id: string; path: string }
  | { do: "delete"; ids: string[] }
  | ({ do: "addFolder" } & Folder)
  | { do: "dropFolder" | "closeFolder" | "openFolder" | "leaveFolder"; id: string }
  | { do: "takeOut"; id: string; who: string }
  | { do: "theme"; name: string; theme: ThemeName }
  | { do: "profile"; name: string; avatar: string | null };

/** What an account holds. */
export type Holds = { dumps: Dump[]; folders: Folder[]; profile: Profile | null; shared: Shared | null };

/** What the account answers: everything new since the last time, or all of it. */
export type News = Holds & {
  /** Null when it is what the phone has already. */
  shared: Shared | null;
  /** To say next time as `since`. */
  now: string;
  /** Dumps that were deleted since. */
  gone: string[];
  /** How many dumps there are. */
  total: number;
  account: Account;
};

/** What a link shows. The photos have no names, only numbers. */
export type Seen = Pick<Dump, "body" | "date"> & { theme: string | null; photos: Pick<Photo, "type" | "size">[] };
export type Invited = { folder: string; by: string | null };

/** A phone that wants notifications, see worker/bell.ts. */
export type Bell = {
  push: { endpoint: string; p256dh: string; auth: string };
  at: string | null;
  zone: string;
  lines: string[];
  closing: string;
  away: string;
};
