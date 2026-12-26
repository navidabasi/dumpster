import type { ThemeName } from "@/lib/themes";
import type { Account, AvatarChange, Dump, DumpPatch, Folder, NewDump, Photo, PhotoFile, Profile } from "./types";

/** `isNew` is true when this sign-in made the account. */
export type Entered = { account: Account; isNew: boolean };

export type Watcher = {
  dumps(list: Dump[]): void;
  folders(list: Folder[]): void;
  profile(profile: Profile): void;
  trouble(error: unknown): void;
};

/**
 * Everything the app needs from the outside world. There are two of these: firebase.ts, and
 * local.ts, which keeps everything in this browser and only pretends to sign you in.
 */
export interface Backend {
  /** Calls back once with whoever is signed in (or null), then again on every change. */
  start(onAccount: (account: Account | null) => void): void;

  signUp(email: string, password: string): Promise<Entered>;
  signIn(email: string, password: string): Promise<Entered>;
  google(): Promise<Entered>;
  resetPassword(email: string): Promise<void>;
  /** Signs out and wipes what this device kept of the account. */
  signOut(): Promise<void>;

  /** Live dumps, folders and profile of one account. Returns a function that stops it. */
  watch(account: Account, theme: ThemeName, watcher: Watcher): () => void;
  /** True while something written here has not reached the account yet. */
  unsent(): boolean;

  newId(): string;
  /**
   * Saves photos first, then the dump. Resolves once the dump is safe, rejects (leaving nothing
   * behind) if it is not. `again` says this id was tried before: if that try did arrive after all,
   * nothing is saved twice. `onLost` is called if the account turns the dump down later, after
   * this resolved.
   */
  addDump(uid: string, dump: NewDump, again: boolean, onLost: (error: unknown) => void): Promise<void>;
  editDump(uid: string, id: string, patch: DumpPatch): Promise<void>;
  deleteDumps(uid: string, dumps: Dump[]): Promise<void>;
  /** Puts more photos in a saved dump, after the ones it has. All of them, or none. */
  addPhotos(uid: string, id: string, photos: PhotoFile[]): Promise<void>;
  deletePhoto(uid: string, dump: Dump, photo: Photo): Promise<void>;

  addFolder(uid: string, folder: Folder): Promise<void>;
  /** Deletes the folder only; the dumps in it stay, without a folder. */
  deleteFolder(uid: string, id: string, dumpIds: string[]): Promise<void>;

  saveTheme(uid: string, theme: ThemeName): Promise<void>;
  saveProfile(uid: string, name: string, avatar: AvatarChange, before: Profile): Promise<void>;

  /** An address an <img> can load. */
  fileUrl(path: string): Promise<string>;
}
