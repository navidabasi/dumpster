import type { ThemeName } from "@/lib/themes";

export const MAX_PHOTOS = 5;
export const MAX_PHOTO_BYTES = 8 * 1024 * 1024;
export const MAX_AVATAR_BYTES = 5 * 1024 * 1024;
export const MAX_BODY = 100_000;
export const MAX_NAME = 60;
export const MAX_FOLDER_NAME = 32;
export const MIN_PASSWORD = 8;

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
  folderId: string | null;
  photos: Photo[];
};

export type DumpPatch = Partial<Pick<Dump, "body" | "date" | "fav" | "folderId">>;

export type Folder = { id: string; name: string; createdAt: number };

export type Profile = { displayName: string; avatarPath: string | null; theme: ThemeName | null };

export type Account = { uid: string; email: string; name: string };

/** A photo that is not saved yet. */
export type PhotoFile = { id: string; type: string; size: number; blob: Blob };

export type NewDump = {
  id: string;
  body: string;
  date: string;
  fav: boolean;
  folderId: string | null;
  photos: PhotoFile[];
};

export type AvatarChange = { kind: "keep" } | { kind: "remove" } | { kind: "set"; file: File };
