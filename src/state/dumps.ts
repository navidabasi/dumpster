import { type Seen, change, fetchPhoto } from "@/data/outbox";
import {
  type Dump,
  extensionFor,
  type Folder,
  isMine,
  MAX_BODY,
  MAX_FOLDER_NAME,
  type Op,
  type Photo,
  type PhotoFile,
  type Shared,
} from "@/data/types";
import { isIsoDay, today } from "@/lib/dates";
import { newId } from "@/lib/id";
import { THEMES } from "@/lib/themes";
import {
  clearDraft,
  draftId,
  draftReady,
  fitting,
  guestFolders,
  guestFoldersMoved,
  savedElsewhere,
  setWaiting,
} from "./draft";
import { wordsFor, wordsNow } from "./lang";
import { burst } from "./motion";
import { ask, go, say, scrollToSection } from "./nav";
import { others } from "./sharing";
import { showPhotoFrom } from "./photos";
import { calm, find, rig } from "./rig";
import { folderName, getState, newestFirst, setState, shown } from "./store";

/** What the account holds, with every change made here already in it; see data/outbox.ts. */
let all: Dump[] = [];
/** Being dumped: kept off the screen until its animation is done. */
let falling: string | null = null;

const currentDumps = (): Dump[] => all.filter((dump) => dump.id !== falling).sort(newestFirst);

/** What others share with them, the way it is shown. Made again only when something in it changed. */
let shared: Shared | null = null;
let theirs: Dump[] = [];
function together(now: Shared | null): Dump[] {
  if (now !== shared) theirs = (now?.dumps ?? []).map((dump) => ({ ...dump, fav: false }));
  shared = now;
  return theirs;
}

/** Puts the current list on screen, keeping whatever dump is in the light where it is. */
function publish(): void {
  const s = getState();
  const lit = shown(s)[s.i]?.id;
  const next = { ...s, dumps: currentDumps(), theirs: together(shared) };
  const list = shown(next);
  const found = list.findIndex((dump) => dump.id === lit);
  const i = found >= 0 ? found : Math.max(0, Math.min(s.i, list.length - 1));
  setState({ dumps: next.dumps, theirs: next.theirs, i });
}

/** Something changed, here or in the account. */
export function receive({ dumps, folders, profile, held, heard, since, shared: now }: Seen): void {
  all = dumps;
  together(now);
  publish();
  const known = now?.folders ?? [];
  const sorted = [
    ...folders.map((folder) => known.find(({ id }) => id === folder.id) ?? folder),
    ...known.filter((folder) => !isMine(folder)),
  ].sort((a, b) => a.createdAt - b.createdAt);
  setState((s) => ({
    held,
    profile,
    folders: sorted,
    loaded: heard || since !== null,
    // the folder being looked at may have been deleted on another device
    sift: s.sift && s.sift !== "fav" && !sorted.some((folder) => folder.id === s.sift) ? null : s.sift,
  }));
}

/** Signed out: nothing of the account stays in memory. */
export function forgetDumps(): void {
  all = [];
  falling = null;
  together(null);
}

const complain = (error: unknown): void => say(wordsFor(error));

/** Makes a change. It is on screen when this returns; the account gets it when it can. */
const make = (op: Op, photos?: Map<string, Blob>): void => void change(op, photos).catch(complain);

/** Gives new photos their place in a dump, and shows them from here. */
function place(uid: string, dump: string, files: PhotoFile[]): { photos: Photo[]; blobs: Map<string, Blob> } {
  const blobs = new Map<string, Blob>();
  const photos = files.map(({ id, type, size, blob }) => {
    const path = `users/${uid}/dumps/${dump}/${id}.${extensionFor(type)}`;
    blobs.set(path, blob);
    showPhotoFrom(path, blob);
    return { path, type, size };
  });
  return { photos, blobs };
}

// ---- hearts, words, dates

export function like(id: string, from: Element): void {
  const dump = getState().dumps.find((other) => other.id === id);
  if (!dump) return;
  if (!dump.fav) burst(from);
  make({ do: "edit", id, fav: !dump.fav });
}

export function likeDraft(from: Element): void {
  const { draftFav } = getState();
  if (!draftFav) burst(from);
  setState({ draftFav: !draftFav });
}

export function startEdit(dump: Dump): void {
  const s = getState();
  if (s.edit === dump.id || dump.by) return;
  const section = shown(s).findIndex((other) => other.id === dump.id) + 1;
  // the card keeps its size while its photos turn into small ones, so the words stay where they are
  const card = find(`[data-secn="${section}"] article`);
  if (card) rig.root?.style.setProperty("--held", `${card.offsetHeight}px`);
  setState({ edit: dump.id, editText: dump.body, editDate: dump.date });
  // one of its neighbours: bring it into the light first
  if (section && section !== rig.section) scrollToSection(false, section);
}

/** More photos for a dump that is already saved. */
export async function attach(dump: Dump, files: File[]): Promise<void> {
  const { account, adding } = getState();
  if (!account || adding) return;
  setState({ adding: dump.id });
  const added = await fitting(files, dump.photos.length);
  setState({ adding: null });
  if (!added.length || getState().account?.uid !== account.uid) return;
  const { photos, blobs } = place(account.uid, dump.id, added);
  make({ do: "addPhotos", id: dump.id, photos }, blobs);
}

export function saveEdit(): void {
  const s = getState();
  const dump = s.dumps.find((other) => other.id === s.edit);
  if (!dump) return setState({ edit: null });
  const body = s.editText.trim();
  if (!body) return say(wordsNow().say.needsWords);
  if (body.length > MAX_BODY) return say(wordsNow().say.tooLong);
  const date = isIsoDay(s.editDate) ? s.editDate : dump.date;
  setState({ edit: null });
  if (body !== dump.body || date !== dump.date) make({ do: "edit", id: dump.id, body, date });
  go({});
}

/** Somebody else's dump, as one of their own from now on. */
export async function keepCopy({ body, date, photos }: Dump): Promise<void> {
  const { account } = getState();
  if (!account) return;
  const id = newId();
  try {
    const files = await Promise.all(
      photos.map(async ({ type, size, path }) => ({ id: newId(), type, size, blob: await fetchPhoto(path) })),
    );
    const mine = place(account.uid, id, files);
    await change(
      { do: "add", id, body, date, fav: false, folderId: null, photos: mine.photos, createdAt: Date.now() },
      mine.blobs,
    );
    say(wordsNow().dump.kept);
  } catch (error) {
    complain(error);
  }
}

// ---- throwing away

function remove(dumps: Dump[]): void {
  const s = getState();
  if (!s.account) return;
  const ids = dumps.map((dump) => dump.id);
  const left = shown(s).filter((dump) => !ids.includes(dump.id));
  make({ do: "delete", ids });
  setState({
    i: Math.max(0, Math.min(s.i, left.length - 1)),
    edit: null,
    chosen: {},
    selecting: false,
    sheet: null,
    flip: s.flip + 1,
  });
}

export function askDelete(dump: Dump): void {
  const t = wordsNow().ask;
  ask({
    title: t.dump,
    body: dump.photos.length ? t.dumpGoesWithPhotos : t.dumpGoes,
    label: t.delete,
    dump,
    yes: () => remove([dump]),
  });
}

export function askDeleteMany(dumps: Dump[]): void {
  const t = wordsNow().ask;
  ask({
    title: t.dumps(dumps.length),
    body: t.dumpsGo,
    label: t.deleteThem(dumps.length),
    yes: () => remove(dumps),
  });
}

export function askDeleteDays(days: string[]): void {
  const t = wordsNow().ask;
  ask({
    title: t.days,
    body: t.daysGo(days.length),
    label: t.delete,
    yes: () => remove(getState().dumps.filter((dump) => days.includes(dump.date))),
  });
}

export function askDeletePhoto(dump: Dump, photo: Photo): void {
  const t = wordsNow().ask;
  ask({
    title: t.photo,
    body: t.photoGoes,
    label: t.delete,
    dump,
    photo,
    yes: () => {
      const { photo: open } = getState();
      const left = dump.photos.filter((other) => other.path !== photo.path);
      setState({
        sheet: null,
        zoomed: false,
        from: null,
        // null while the photo is taken out of a dump that is being edited
        photo: open === null || !left.length ? null : Math.min(open, left.length - 1),
      });
      make({ do: "dropPhoto", id: dump.id, path: photo.path });
    },
  });
}

// ---- folders

/** Makes a folder, or finds the one that already has this name. */
export function makeFolder(typed: string): string | null {
  const name = [...typed.trim().toLowerCase()].slice(0, MAX_FOLDER_NAME).join("");
  if (!name) return null;
  const { account, folders } = getState();
  const known = folders.find((folder) => folder.name === name && isMine(folder));
  if (known) return known.id;
  const folder = { id: newId(), name, createdAt: Date.now() };
  if (account) make({ do: "addFolder", ...folder });
  else setState({ folders: [...folders, folder] });
  return folder.id;
}

/** Puts whatever the folder dialog was opened for into this folder, or into none. */
export function fileInto(folderId: string | null): void {
  const { filing } = getState();
  setState({ sheet: null, ...(filing === "draft" ? { draftFolder: folderId } : {}) });
  if (filing && filing !== "draft") make({ do: "edit", id: filing, folderId });
}

function deleteFolder(folder: Folder, back?: "folder"): void {
  const s = getState();
  // the others in it have two days to keep what they want
  if (folder.people) {
    setState({ sheet: "people", about: folder.id });
    return make({ do: "dropFolder", id: folder.id });
  }
  setState({ draftFolder: s.draftFolder === folder.id ? null : s.draftFolder, sheet: back ?? null });
  if (s.sift === folder.id) go({ sift: null, i: 0 });
  if (!s.account) return setState({ folders: s.folders.filter((other) => other.id !== folder.id) });
  make({ do: "dropFolder", id: folder.id });
}

export function askDeleteFolder(folder: Folder, back?: "folder"): void {
  const { ask: t, people } = wordsNow();
  ask({
    title: t.folder(folder.name),
    body: folder.people ? people.deleteBody(others(folder)) : t.folderGoes,
    label: t.deleteFolder,
    yes: () => deleteFolder(folder, back),
    back,
  });
}

/** Folders a visitor made move into their account, joining any that already have the same name. */
function moveGuestFolders(): void {
  const mine = guestFolders();
  if (!mine.length) return;
  const { folders, draftFolder } = getState();
  let chosen = draftFolder;
  for (const folder of mine) {
    const same = folders.find((other) => other.name === folder.name && isMine(other));
    if (same && draftFolder === folder.id) chosen = same.id;
    if (!same) make({ do: "addFolder", ...folder });
  }
  setState({ draftFolder: chosen });
  guestFoldersMoved();
}

// ---- dump it

const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

async function until(is: () => boolean, ms: number): Promise<void> {
  for (const end = Date.now() + ms; !is() && Date.now() < end;) await pause(40);
}

/** Resolves when the account's dumps are here, or after a few seconds without them. */
export const whenLoaded = (): Promise<void> => until(() => getState().loaded, 8000);

/** One tab at a time, so a dump waiting in two of them is saved by one. */
async function inTurn(work: () => Promise<void>): Promise<void> {
  if ("locks" in navigator) await navigator.locks.request("dumpster-dump", work);
  else await work();
}

let idleTimer: ReturnType<typeof setTimeout> | undefined;
let freshTimer: ReturnType<typeof setTimeout> | undefined;

export async function dumpIt(): Promise<void> {
  await draftReady();
  await until(() => getState().ready, 8000);
  const s = getState();
  const body = s.text.trim();
  if (s.phase === "melting") return;
  if (!body && !s.draft.length) {
    return say(wordsNow().say.writeFirst, 2600);
  }
  if (body.length > MAX_BODY) return say(wordsNow().say.tooLong);
  if (!s.account) {
    setWaiting(true);
    // no use asking for an account now: state/account.ts does it once they are back online
    if (!navigator.onLine) return say(wordsNow().say.safeHere);
    setState({ gate: "up", owe: true, gone: false, pop: null });
    return;
  }

  const { uid } = s.account;
  const still = calm();
  const { theatre } = THEMES[s.theme];
  const land = s.theme === "landfill";
  const words = body || wordsNow().write.justPhotos;
  setState({ phase: "melting" });
  if (!still && !land && !theatre) rig.stage?.drop(Math.max(36, Math.min(76, 28 + Math.sqrt(body.length) * 3.4)));
  const animation = pause(still ? 0 : theatre ? 640 : land ? 420 : 1200);

  const id = draftId();
  try {
    await whenLoaded();
    await inTurn(async () => {
      if (savedElsewhere()) return;
      moveGuestFolders();
      falling = id;
      const { draft, draftFav, draftFolder, folders } = getState();
      const folderId = folderName(folders, draftFolder) ? draftFolder : null;
      const { photos, blobs } = place(uid, id, draft);
      await change(
        { do: "add", id, date: today(), body: words, fav: draftFav, folderId, photos, createdAt: Date.now() },
        blobs,
      );
      clearDraft();
    });
    await animation;
  } catch (error) {
    falling = null;
    publish();
    setState({ phase: "idle" });
    return complain(error); // it is still on the page
  }
  const now = getState();
  if (now.account?.uid !== uid) return; // signed out while it was on its way
  falling = null;
  const dumps = currentDumps();
  setState({
    dumps,
    hint: (now.hint ?? 0) + 1,
    text: "",
    draft: [],
    draftFav: false,
    draftFolder: null,
    sift: null,
    i: Math.max(
      0,
      dumps.findIndex((dump) => dump.id === id),
    ),
    fresh: id,
    phase: "done",
    flip: now.flip + 1,
    view: "timeline",
    dir: 1,
  });
  if (land && !still) setTimeout(() => rig.stage?.thud(), 480);
  clearTimeout(idleTimer);
  clearTimeout(freshTimer);
  idleTimer = setTimeout(() => getState().phase === "done" && setState({ phase: "idle" }), still ? 1200 : 1700);
  freshTimer = setTimeout(() => setState({ fresh: null }), 2300);
}
