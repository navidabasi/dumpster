import type { Dump, Folder, Holds, News, Op, Photo, Shared } from "./types";

// What changes do to an account. The database has the last word (save() in supabase/migrations); this is the
// same thing on the phone, so a change shows at once and can wait there for a connection.

/** What an account held the last time we heard from it. `since` is null as long as that isn't all of it. */
export type Kept = Holds & { since: string | null };
export const NOTHING: Kept = { dumps: [], folders: [], profile: null, shared: null, since: null };

/** How long a shared folder stays open once it is on its way out; see share() in the database. */
const TWO_DAYS = 48 * 60 * 60 * 1000;

/** A change without the word that says which one it is. */
function bare<T extends { do: string }>(op: T): Omit<T, "do"> {
  const rest: Partial<T> = { ...op };
  delete rest.do;
  return rest as Omit<T, "do">;
}

const changed = <T extends { id: string }>(list: T[], id: string, change: (one: T) => T): T[] =>
  list.map((one) => (one.id === id ? change(one) : one));

const nowhere = (dumps: Dump[], folder: string): Dump[] =>
  dumps.map((dump) => (dump.folderId === folder ? { ...dump, folderId: null } : dump));

export function after<T extends Holds>(had: T, op: Op): T {
  const { dumps, folders, profile, shared } = had;
  const together = (id: string, change: (folder: Folder) => Folder): Shared | null =>
    shared && { ...shared, folders: changed(shared.folders, id, change) };
  switch (op.do) {
    case "add":
      return dumps.some(({ id }) => id === op.id) ? had : { ...had, dumps: [...dumps, bare(op)] };
    case "edit":
      return { ...had, dumps: changed(dumps, op.id, (dump) => ({ ...dump, ...bare(op) })) };
    case "addPhotos": {
      const isNew = (photo: Photo) => !op.photos.some(({ path }) => path === photo.path);
      return {
        ...had,
        dumps: changed(dumps, op.id, (dump) => ({ ...dump, photos: [...dump.photos.filter(isNew), ...op.photos] })),
      };
    }
    case "dropPhoto": {
      const stays = (photo: Photo) => photo.path !== op.path;
      return { ...had, dumps: changed(dumps, op.id, (dump) => ({ ...dump, photos: dump.photos.filter(stays) })) };
    }
    case "delete":
      return { ...had, dumps: dumps.filter(({ id }) => !op.ids.includes(id)) };
    case "addFolder":
      return folders.some(({ id }) => id === op.id) ? had : { ...had, folders: [...folders, bare(op)] };
    case "dropFolder":
      if (!shared?.folders.some(({ id }) => id === op.id))
        return { ...had, folders: folders.filter(({ id }) => id !== op.id), dumps: nowhere(dumps, op.id) };
    // falls through: the others in it get their two days
    case "closeFolder":
      return { ...had, shared: together(op.id, (f) => ({ ...f, closes: f.closes ?? Date.now() + TWO_DAYS })) };
    case "openFolder":
      return { ...had, shared: together(op.id, (folder) => ({ ...folder, closes: null })) };
    case "takeOut": {
      const people = together(op.id, (f) => ({ ...f, people: f.people?.filter(({ uid }) => uid !== op.who) }));
      const stays = ({ by, folderId }: { by?: string; folderId: string | null }) => by !== op.who || folderId !== op.id;
      return { ...had, shared: people && { ...people, dumps: people.dumps.filter(stays) } };
    }
    case "leaveFolder":
      return {
        ...had,
        dumps: nowhere(dumps, op.id),
        shared: shared && {
          ...shared,
          folders: shared.folders.filter(({ id }) => id !== op.id),
          dumps: shared.dumps.filter(({ folderId }) => folderId !== op.id),
        },
      };
    case "theme":
      return { ...had, profile: { displayName: op.name, avatarPath: null, ...profile, theme: op.theme } };
    case "profile":
      return { ...had, profile: { theme: null, ...profile, displayName: op.name, avatarPath: op.avatar } };
  }
}

export function withNews({ dumps, since, shared }: Kept, news: News): Kept {
  const known = new Set([...news.gone, ...news.dumps.map(({ id }) => id)]);
  const rest = since === null ? [] : dumps.filter(({ id }) => !known.has(id));
  const all = [...rest, ...news.dumps];
  // one short or one too many: something passed us by, so ask for everything next time
  return {
    dumps: all,
    folders: news.folders,
    profile: news.profile,
    shared: news.shared ?? shared,
    since: all.length === news.total ? news.now : null,
  };
}

/** The photos and faces in here. */
export const pathsIn = ({ dumps, profile }: Pick<Holds, "dumps" | "profile">): string[] => [
  ...dumps.flatMap(({ photos }) => photos.map(({ path }) => path)),
  ...(profile?.avatarPath ? [profile.avatarPath] : []),
];

/** Photos and faces of the others in shared folders. */
export const pathsShared = (shared: Shared | null): string[] => [
  ...(shared?.dumps ?? []).flatMap(({ photos }) => photos.map(({ path }) => path)),
  ...(shared?.folders ?? []).flatMap(({ people = [] }) => people.flatMap(({ avatarPath }) => avatarPath ?? [])),
];

/** The ones a change brings along. */
export const pathsOf = (op: Op): string[] =>
  op.do === "add" || op.do === "addPhotos"
    ? op.photos.map(({ path }) => path)
    : op.do === "profile" && op.avatar
      ? [op.avatar]
      : [];

/** The dump a change is about, if it is about one. */
export const dumpOf = (op: Op): string | null =>
  op.do === "add" || op.do === "edit" || op.do === "addPhotos" || op.do === "dropPhoto" ? op.id : null;
