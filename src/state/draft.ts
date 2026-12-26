import { IMAGE_TYPES, MAX_PHOTO_BYTES, MAX_PHOTOS, type Folder, type PhotoFile } from "@/data/types";
import { done, finished, openDb } from "@/data/idb";
import { newId } from "@/lib/id";
import { say } from "./nav";
import { type DraftPhoto, getState, setState, type State } from "./store";

// What you are writing outlives reloads, closed tabs and failed sign-ins. The words go into
// localStorage on every key press, which is instant; photos are files, so they go into IndexedDB.

const KEY = "dumpster:draft";

type Saved = {
  /** The id the dump will have. Fixed before the first try, so trying again can't make two. */
  id: string;
  text: string;
  fav: boolean;
  folder: string | null;
  /** Folders a visitor made before having an account. */
  folders: Folder[];
  photos: Omit<PhotoFile, "blob">[];
  /** They pressed "dump it." and only need to sign up. */
  waiting: boolean;
  /** The words of a try whose answer never came. */
  tried: string | null;
};

const blank = (): Saved => ({
  id: newId(),
  text: "",
  fav: false,
  folder: null,
  folders: [],
  photos: [],
  waiting: false,
  tried: null,
});

let saved = blank();
/** Saved or thrown away, but still on screen until its animation is over. Don't store it again. */
let over = false;
/** Whether localStorage took the draft; false in some private windows. */
let stored = false;
let photosBack: Promise<void> = Promise.resolve();
let db: Promise<IDBDatabase> | null = null;

const photoStore = async (mode: IDBTransactionMode) => {
  db ??= openDb("dumpster-draft", 1, (fresh) => fresh.createObjectStore("photos"));
  const tx = (await db).transaction("photos", mode);
  return { store: tx.objectStore("photos"), tx };
};

async function changePhotos(change: (store: IDBObjectStore) => void): Promise<void> {
  try {
    const { store, tx } = await photoStore("readwrite");
    change(store);
    await finished(tx);
  } catch {
    // private browsing: the photos last until the tab closes
    db = null;
  }
}

function write(): void {
  try {
    const empty = !saved.text && !saved.photos.length && !saved.fav && !saved.folder && !saved.folders.length;
    if (empty) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, JSON.stringify(saved));
    stored = !empty;
  } catch {
    stored = false; // private browsing, or no room
  }
}

/** Keeps the stored draft in step with the screen. Called on every state change; mostly does nothing. */
export function keepDraft(s: State): void {
  if (over && (s.text || s.draft.length)) return;
  over = false;
  const folders = s.account ? saved.folders : s.folders;
  const same =
    s.text === saved.text &&
    s.draftFav === saved.fav &&
    s.draftFolder === saved.folder &&
    folders === saved.folders &&
    s.draft.length === saved.photos.length;
  if (same) return;
  const photos = s.draft.map(({ id, type, size }) => ({ id, type, size }));
  saved = { ...saved, text: s.text, fav: s.draftFav, folder: s.draftFolder, folders, photos };
  write();
}

/** Brings back what was being written. The words are there at once, the photos a moment later. */
export function restoreDraft(): void {
  try {
    const found = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<Saved> | null;
    if (found) saved = { ...blank(), ...found };
    stored = found !== null;
  } catch {
    // unreadable: start clean
  }
  const { photos } = saved;
  setState({ text: saved.text, draftFav: saved.fav, draftFolder: saved.folder, folders: saved.folders });
  if (photos.length) photosBack = bringPhotosBack(photos);
}

async function bringPhotosBack(photos: Saved["photos"]): Promise<void> {
  try {
    const { store } = await photoStore("readonly");
    const blobs = await Promise.all(photos.map(({ id }) => done<Blob | undefined>(store.get(id))));
    const back = photos.flatMap((photo, k): DraftPhoto[] => {
      const blob = blobs[k];
      return blob ? [{ ...photo, blob, url: URL.createObjectURL(blob) }] : [];
    });
    setState((s) => ({ draft: [...back, ...s.draft].slice(0, MAX_PHOTOS) }));
  } catch {
    // the words are still here
  }
}

export const draftReady = (): Promise<void> => photosBack;
export const draftId = (): string => saved.id;
export const isWaiting = (): boolean => saved.waiting;
export const guestFolders = (): Folder[] => saved.folders;

export function setWaiting(waiting: boolean): void {
  if (saved.waiting === waiting) return;
  saved = { ...saved, waiting };
  write();
}

/** Two tabs can hold the same waiting dump and both get signed in. True if the other one saved it. */
export function savedElsewhere(): boolean {
  if (!saved.waiting || !stored) return false;
  try {
    const found = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<Saved> | null;
    return found?.id !== saved.id;
  } catch {
    return false;
  }
}

/** The visitor's folders now exist in the account. */
export function guestFoldersMoved(): void {
  saved = { ...saved, folders: [] };
  write();
}

/**
 * Called right before saving. Says whether exactly this dump was tried before. If the words changed
 * since, it gets a new id: should the first try turn up after all, both versions are kept.
 */
export function markTried(body: string): boolean {
  const again = saved.tried === body;
  saved = { ...saved, id: saved.tried === null || again ? saved.id : newId(), tried: body };
  write();
  return again;
}

/** The dump is saved, or thrown away: start with an empty page. */
export function clearDraft(): void {
  const ids = saved.photos.map((photo) => photo.id);
  saved = blank();
  over = true;
  stored = false;
  try {
    localStorage.removeItem(KEY);
  } catch {
    // nothing was stored either
  }
  if (ids.length) void changePhotos((store) => ids.forEach((id) => store.delete(id)));
  const { draft } = getState();
  // the copies drifting off the screen still show them for a moment
  setTimeout(() => draft.forEach((photo) => URL.revokeObjectURL(photo.url)), 3000);
}

/** The account turned a dump down after we thought it was saved: back into the composer with it. */
export function putBack(body: string, photos: DraftPhoto[]): void {
  const back = photos.map((photo) => ({ ...photo, url: URL.createObjectURL(photo.blob) }));
  setState((s) => ({
    text: [body, s.text].filter(Boolean).join("\n\n"),
    draft: [...back, ...s.draft].slice(0, MAX_PHOTOS),
  }));
  if (back.length) void changePhotos((store) => back.forEach((photo) => store.put(photo.blob, photo.id)));
}

/** The photos among these files that fit in a dump that has `taken` already. Says so when some don't. */
export function fitting(files: File[], taken: number): PhotoFile[] {
  const good = files.filter((file) => IMAGE_TYPES.includes(file.type) && file.size > 0 && file.size <= MAX_PHOTO_BYTES);
  const added = good
    .slice(0, Math.max(0, MAX_PHOTOS - taken))
    .map((file) => ({ id: newId(), type: file.type, size: file.size, blob: file }));
  if (added.length < files.length) {
    say(
      good.length < files.length
        ? "photos can be JPG, PNG or WEBP, up to 8MB each."
        : `up to ${MAX_PHOTOS} photos in one dump.`,
    );
  }
  return added;
}

export function addPhotos(files: File[]): void {
  const { draft } = getState();
  const added = fitting(files, draft.length).map((photo) => ({ ...photo, url: URL.createObjectURL(photo.blob) }));
  if (!added.length) return;
  setState({ draft: [...draft, ...added] });
  void changePhotos((store) => added.forEach((photo) => store.put(photo.blob, photo.id)));
}

export function removePhoto(k: number): void {
  const { draft } = getState();
  const photo = draft[k];
  if (!photo) return;
  setState({ draft: draft.filter((other) => other !== photo), sheet: null });
  URL.revokeObjectURL(photo.url);
  void changePhotos((store) => store.delete(photo.id));
}
