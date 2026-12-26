import { backend } from "@/data";
import { codeOf, wordsFor } from "@/data/errors";
import { type Dump, type DumpPatch, type Folder, MAX_BODY, MAX_FOLDER_NAME, type Photo } from "@/data/types";
import { isIsoDay, today } from "@/lib/dates";
import { newId } from "@/lib/id";
import { plural } from "@/lib/text";
import { THEMES } from "@/lib/themes";
import {
  clearDraft,
  draftId,
  draftReady,
  fitting,
  guestFolders,
  guestFoldersMoved,
  markTried,
  putBack,
  savedElsewhere,
  setWaiting,
} from "./draft";
import { burst } from "./motion";
import { ask, go, say, scrollToSection } from "./nav";
import { showPhotoFrom } from "./photos";
import { calm, find, rig } from "./rig";
import { type DraftPhoto, folderName, getState, setState, shown } from "./store";

// ---- what the account sent us, plus what we changed and it has not confirmed yet

let fromAccount: Dump[] = [];
let foldersFromAccount: Folder[] = [];
/** Edits shown at once. Each stays until the account's copy says the same. */
const edits = new Map<string, DumpPatch>();
/** Deleted here, still on the account's list. */
const deleted = new Set<string>();
const deletedFolders = new Set<string>();
const newFolders = new Map<string, Folder>();
/** Being dumped: kept off the screen until its animation is done. */
let falling: string | null = null;

const newestFirst = (a: Dump, b: Dump): number =>
  a.date === b.date ? b.createdAt - a.createdAt : a.date < b.date ? 1 : -1;

function currentDumps(): Dump[] {
  return fromAccount
    .filter((dump) => !deleted.has(dump.id) && dump.id !== falling)
    .map((dump) => (edits.has(dump.id) ? { ...dump, ...edits.get(dump.id) } : dump))
    .sort(newestFirst);
}

/** Puts the current list on screen, keeping whatever dump is in the light where it is. */
function publish(): void {
  const s = getState();
  const lit = shown(s)[s.i]?.id;
  const next = { ...s, dumps: currentDumps() };
  const list = shown(next);
  const found = list.findIndex((dump) => dump.id === lit);
  const i = found >= 0 ? found : Math.max(0, Math.min(s.i, list.length - 1));
  setState({ dumps: next.dumps, i });
}

export function receiveDumps(list: Dump[]): void {
  const ids = new Set(list.map((dump) => dump.id));
  for (const id of deleted) if (!ids.has(id)) deleted.delete(id);
  for (const dump of list) {
    const edit = edits.get(dump.id);
    if (edit && (Object.keys(edit) as (keyof DumpPatch)[]).every((key) => edit[key] === dump[key]))
      edits.delete(dump.id);
  }
  fromAccount = list;
  publish();
  if (!getState().loaded) setState({ loaded: true });
}

function publishFolders(): void {
  const folders = [...foldersFromAccount, ...newFolders.values()]
    .filter((folder) => !deletedFolders.has(folder.id))
    .sort((a, b) => a.createdAt - b.createdAt);
  setState((s) => ({
    folders,
    // the folder being looked at may have been deleted on another device
    sift: s.sift && s.sift !== "fav" && !folders.some((folder) => folder.id === s.sift) ? null : s.sift,
  }));
}

export function receiveFolders(list: Folder[]): void {
  const ids = new Set(list.map((folder) => folder.id));
  for (const id of ids) newFolders.delete(id);
  for (const id of deletedFolders) if (!ids.has(id)) deletedFolders.delete(id);
  foldersFromAccount = list;
  publishFolders();
}

/** Signed out: nothing of the account stays in memory. */
export function forgetDumps(): void {
  fromAccount = [];
  foldersFromAccount = [];
  edits.clear();
  deleted.clear();
  deletedFolders.clear();
  newFolders.clear();
  falling = null;
}

const complain = (error: unknown): void => say(wordsFor(error));

/** Shows an edit at once and sends it; takes it back if the account refuses. */
function patch(id: string, change: DumpPatch): void {
  const { account } = getState();
  if (!account) return;
  const edit = { ...edits.get(id), ...change };
  edits.set(id, edit);
  publish();
  void backend()
    .then((b) => b.editDump(account.uid, id, change))
    .catch((error: unknown) => {
      if (edits.get(id) === edit) edits.delete(id);
      publish();
      complain(error);
    });
}

// ---- hearts, words, dates

export function like(id: string, from: Element): void {
  const dump = getState().dumps.find((other) => other.id === id);
  if (!dump) return;
  if (!dump.fav) burst(from);
  patch(id, { fav: !dump.fav });
}

export function likeDraft(from: Element): void {
  const { draftFav } = getState();
  if (!draftFav) burst(from);
  setState({ draftFav: !draftFav });
}

export function startEdit(dump: Dump): void {
  const s = getState();
  if (s.edit === dump.id) return;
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
  const photos = fitting(files, dump.photos.length);
  if (!photos.length) return;
  setState({ adding: dump.id });
  try {
    await (await backend()).addPhotos(account.uid, dump.id, photos);
  } catch (error) {
    complain(error);
  }
  setState({ adding: null });
}

export function saveEdit(): void {
  const s = getState();
  const dump = s.dumps.find((other) => other.id === s.edit);
  if (!dump) return setState({ edit: null });
  const body = s.editText.trim();
  if (!body) return say("a dump needs a few words. to get rid of it, use the bin.");
  if (body.length > MAX_BODY) return say("that's too long for one dump. try it in two.");
  const date = isIsoDay(s.editDate) ? s.editDate : dump.date;
  setState({ edit: null });
  if (body !== dump.body || date !== dump.date) patch(dump.id, { body, date });
  go({});
}

// ---- throwing away

function remove(dumps: Dump[]): void {
  const s = getState();
  if (!s.account) return;
  const { uid } = s.account;
  const ids = new Set(dumps.map((dump) => dump.id));
  const left = shown(s).filter((dump) => !ids.has(dump.id));
  ids.forEach((id) => deleted.add(id));
  setState({
    dumps: currentDumps(),
    i: Math.max(0, Math.min(s.i, left.length - 1)),
    edit: null,
    chosen: {},
    selecting: false,
    sheet: null,
    flip: s.flip + 1,
  });
  void backend()
    .then((b) => b.deleteDumps(uid, dumps))
    .catch((error: unknown) => {
      ids.forEach((id) => deleted.delete(id));
      publish();
      complain(error);
    });
}

export const askDelete = (dump: Dump): void =>
  ask({
    title: "delete this dump?",
    body: dump.photos.length ? "the words and every photo in it go for good." : "the words go for good.",
    label: "delete",
    dump,
    yes: () => remove([dump]),
  });

export const askDeleteMany = (dumps: Dump[]): void =>
  ask({
    title: `delete ${plural(dumps.length, "dump")}?`,
    body: "the words and every photo in them go for good.",
    label: `delete ${dumps.length > 1 ? "them" : "it"}`,
    yes: () => remove(dumps),
  });

export const askDeleteDays = (days: string[]): void =>
  ask({
    title: "delete these days?",
    body: `${plural(days.length, "day")} of dumps go for good, photos included.`,
    label: "delete",
    yes: () => remove(getState().dumps.filter((dump) => days.includes(dump.date))),
  });

export const askDeletePhoto = (dump: Dump, photo: Photo): void =>
  ask({
    title: "delete this photo?",
    body: "the words stay, the photo goes for good.",
    label: "delete",
    dump,
    photo,
    yes: () => {
      const { account, photo: open } = getState();
      const left = dump.photos.filter((other) => other.path !== photo.path);
      setState({
        sheet: null,
        zoomed: false,
        from: null,
        // null while the photo is taken out of a dump that is being edited
        photo: open === null || !left.length ? null : Math.min(open, left.length - 1),
      });
      if (!account) return;
      const before = fromAccount;
      fromAccount = fromAccount.map((other) => (other.id === dump.id ? { ...other, photos: left } : other));
      publish();
      void backend()
        .then((b) => b.deletePhoto(account.uid, dump, photo))
        .catch((error: unknown) => {
          fromAccount = before;
          publish();
          complain(error);
        });
    },
  });

// ---- folders

/** Makes a folder, or finds the one that already has this name. */
export function makeFolder(typed: string): string | null {
  const name = typed.trim().toLowerCase().slice(0, MAX_FOLDER_NAME);
  if (!name) return null;
  const { account, folders } = getState();
  const known = folders.find((folder) => folder.name === name);
  if (known) return known.id;
  const folder = { id: newId(), name, createdAt: Date.now() };
  if (account) sendFolder(account.uid, folder);
  else setState({ folders: [...folders, folder] });
  return folder.id;
}

function sendFolder(uid: string, folder: Folder): void {
  newFolders.set(folder.id, folder);
  publishFolders();
  void backend()
    .then((b) => b.addFolder(uid, folder))
    .catch((error: unknown) => {
      newFolders.delete(folder.id);
      publishFolders();
      complain(error);
    });
}

/** Puts whatever the folder dialog was opened for into this folder, or into none. */
export function fileInto(folderId: string | null): void {
  const { filing } = getState();
  setState({ sheet: null, ...(filing === "draft" ? { draftFolder: folderId } : {}) });
  if (filing && filing !== "draft") patch(filing, { folderId });
}

function deleteFolder(folder: Folder, back?: "folder"): void {
  const s = getState();
  setState({ draftFolder: s.draftFolder === folder.id ? null : s.draftFolder, sheet: back ?? null });
  if (s.sift === folder.id) go({ sift: null, i: 0 });
  if (!s.account) return setState({ folders: s.folders.filter((other) => other.id !== folder.id) });
  const { uid } = s.account;
  const inside = s.dumps.filter((dump) => dump.folderId === folder.id).map((dump) => dump.id);
  inside.forEach((id) => edits.set(id, { ...edits.get(id), folderId: null }));
  deletedFolders.add(folder.id);
  publish();
  publishFolders();
  void backend()
    .then((b) => b.deleteFolder(uid, folder.id, inside))
    .catch((error: unknown) => {
      inside.forEach((id) => edits.delete(id));
      deletedFolders.delete(folder.id);
      publish();
      publishFolders();
      complain(error);
    });
}

export const askDeleteFolder = (folder: Folder, back?: "folder"): void =>
  ask({
    title: `delete the folder ${folder.name}?`,
    body: "the dumps inside stay in your timeline.",
    label: "delete folder",
    yes: () => deleteFolder(folder, back),
    back,
  });

/** Folders a visitor made move into their account, joining any that already have the same name. */
function moveGuestFolders(uid: string): void {
  const mine = guestFolders();
  if (!mine.length) return;
  const { folders, draftFolder } = getState();
  let chosen = draftFolder;
  for (const folder of mine) {
    const same = folders.find((other) => other.name === folder.name);
    if (same && draftFolder === folder.id) chosen = same.id;
    if (!same) sendFolder(uid, folder);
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
    return say("write something before you dump it.", 2600);
  }
  if (body.length > MAX_BODY) return say("that's too long for one dump. try it in two.");
  if (!s.account) {
    setWaiting(true);
    setState({ gate: "up", owe: true, gone: false, pop: null });
    return;
  }

  const { uid } = s.account;
  const still = calm();
  const { theatre } = THEMES[s.theme];
  const land = s.theme === "landfill";
  const words = body || "just photos.";
  setState({ phase: "melting" });
  if (!still && !land && !theatre) rig.stage?.drop(Math.max(36, Math.min(76, 28 + Math.sqrt(body.length) * 3.4)));
  // a long upload must not leave the animation hanging in the air, so both have to be done
  const animation = pause(still ? 0 : theatre ? 640 : land ? 420 : 1200);

  let id = "";
  let draft: DraftPhoto[] = [];
  let elsewhere = false;
  try {
    await whenLoaded();
    await inTurn(async () => {
      elsewhere = savedElsewhere();
      if (elsewhere) return;
      moveGuestFolders(uid);
      const again = markTried(words);
      id = draftId();
      falling = id;
      const { draftFav, draftFolder, folders } = getState();
      draft = getState().draft;
      const folderId = folderName(folders, draftFolder) ? draftFolder : null;
      const b = await backend();
      const dump = { id, date: today(), body: words, photos: draft, fav: draftFav, folderId };
      await b.addDump(uid, dump, again, (error) => {
        // turned down after all: the words go back on the page rather than nowhere
        if (getState().account?.uid === uid) putBack(body, draft);
        complain(error);
      });
      clearDraft();
    });
    await Promise.all([animation, until(() => elsewhere || fromAccount.some((other) => other.id === id), 1500)]);
  } catch (error) {
    falling = null;
    publish();
    setState({ phase: "idle" });
    say(
      codeOf(error) === "offline"
        ? "you're offline. your dump is safe here, try again when you're back."
        : wordsFor(error),
    );
    return;
  }
  if (elsewhere) return setState({ phase: "idle", text: "", draft: [], draftFav: false, draftFolder: null });

  const now = getState();
  if (now.account?.uid !== uid) return; // signed out while it was on its way
  falling = null;
  const dumps = currentDumps();
  // show the photos we already have instead of fetching them back
  dumps.find((other) => other.id === id)?.photos.forEach((photo, k) => showPhotoFrom(photo.path, draft[k]?.blob));
  setState({
    dumps,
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
