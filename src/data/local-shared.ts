import { newId } from "@/lib/id";
import { Trouble } from "./errors";
import type { Dump, Folder, Holds, Op, Profile, Shared } from "./types";

// What the database does about sharing (supabase/migrations), for local mode: the accounts of one browser share
// with each other. Only so all of it can be used and tested without a server; nothing here keeps anyone out.

const KEY = "dumpster:local-shared";
const HOUR = 60 * 60 * 1000;

type Place = { owner: string; folder: string };
type Table = {
  links: { code: string; uid: string; dump: string; since: number }[];
  invites: (Place & { code: string; at: number })[];
  members: (Place & { uid: string })[];
  closing: (Place & { at: number; ends: boolean })[];
};

const read = (): Table =>
  JSON.parse(localStorage.getItem(KEY) ?? "null") ?? { links: [], invites: [], members: [], closing: [] };
const write = (table: Table): void => localStorage.setItem(KEY, JSON.stringify(table));

const same = (a: Place, b: Place): boolean => a.owner === b.owner && a.folder === b.folder;
/** What this reader calls a folder, and back. */
const nameFor = ({ owner, folder }: Place, reader: string): string =>
  owner === reader ? folder : `${owner}/${folder}`;
function placeOf(id: string, reader: string): Place {
  const [owner, folder] = id.split("/");
  return folder ? { owner, folder } : { owner: reader, folder: id };
}

export type Holder = (uid: string) => Promise<Holds & { profile: Profile | null }>;

/** Links and invites. */
export const share = (uid: string, dump: string, on: boolean): void => {
  const table = read();
  const links = table.links.filter((link) => link.uid !== uid || link.dump !== dump);
  if (on) links.push({ code: newId(), uid, dump, since: Date.now() });
  write({ ...table, links });
};
export const linkOf = (code: string) => read().links.find((link) => link.code === code);

export function invite(uid: string, folder: string): string {
  const table = read();
  const code = newId();
  write({ ...table, invites: [...table.invites, { code, owner: uid, folder, at: Date.now() }] });
  return code;
}
export function inviteOf(code: string): Place {
  const found = read().invites.find((each) => each.code === code && each.at > Date.now() - 24 * HOUR);
  if (!found) throw new Trouble("old-invite");
  return found;
}
export function join(uid: string, code: string): string {
  const { owner, folder } = inviteOf(code);
  if (owner === uid) throw new Trouble("own-invite");
  const table = read();
  write({
    ...table,
    invites: table.invites.filter((each) => each.code !== code),
    members: [...table.members, { owner, folder, uid }],
  });
  return nameFor({ owner, folder }, uid);
}

/** What a change does to who is in a folder with whom. Returns whether that is all it does. */
export function change(uid: string, op: Op): boolean {
  const table = read();
  if (op.do !== "takeOut" && !/^(drop|close|open|leave)Folder$/.test(op.do)) return false;
  const place = placeOf((op as { id: string }).id, uid);
  const others = table.members.filter((each) => !same(each, place));
  const members = table.members.filter((each) => same(each, place));
  const closing = table.closing.filter((each) => !same(each, place));
  switch (op.do) {
    case "leaveFolder":
    case "takeOut": {
      const who = op.do === "takeOut" ? op.who : uid;
      write({ ...table, members: [...others, ...members.filter((each) => each.uid !== who)] });
      return true;
    }
    case "openFolder":
      write({ ...table, closing });
      return true;
    default:
      if (!members.length) return op.do === "closeFolder";
      write({
        ...table,
        invites: table.invites.filter((each) => !same(each, place)),
        closing: [...closing, { ...place, at: Date.now() + 48 * HOUR, ends: op.do === "dropFolder" }],
      });
      return true;
  }
}

/** An account as it sees itself: with its links, and without folders it is no longer in. */
export function mine(uid: string, holds: Holds): Holds {
  const { links, members, closing } = read();
  const isIn = (id: string) => {
    const place = placeOf(id, uid);
    const over = closing.some((each) => same(each, place) && each.at < Date.now());
    return !over && members.some((each) => each.uid === uid && same(each, place));
  };
  const dumps = holds.dumps.map((dump): Dump => {
    const link = links.find((each) => each.uid === uid && each.dump === dump.id);
    const out = dump.folderId?.includes("/") && !isIn(dump.folderId);
    return {
      ...dump,
      folderId: out ? null : dump.folderId,
      link: link && { code: link.code, since: link.since },
    };
  });
  return { ...holds, dumps };
}

export async function shared(uid: string, holds: Holder): Promise<Shared> {
  const { members, closing } = read();
  const places = members.filter((each) => each.uid === uid || each.owner === uid);
  const folders: Folder[] = [];
  const dumps: Shared["dumps"] = [];
  for (const place of places) {
    const id = nameFor(place, uid);
    const closes = closing.find((each) => same(each, place))?.at ?? null;
    if (folders.some((folder) => folder.id === id) || (closes && closes < Date.now())) continue;
    const people: Folder["people"] = [];
    let folder: Folder | undefined;
    for (const who of [place.owner, ...members.filter((each) => same(each, place)).map((each) => each.uid)]) {
      const theirs = await holds(who);
      if (who === place.owner) folder = theirs.folders.find((each) => each.id === place.folder);
      people.push({
        uid: who,
        name: theirs.profile?.displayName ?? null,
        avatarPath: theirs.profile?.avatarPath ?? null,
      });
      if (who === uid) continue;
      for (const { id: dump, body, date, createdAt, photos, folderId } of theirs.dumps)
        if (folderId === nameFor(place, who))
          dumps.push({ id: `${who}~${dump}`, by: who, body, date, createdAt, photos, folderId: id });
    }
    if (folder) folders.push({ ...folder, id, people, closes });
  }
  return { mark: JSON.stringify([folders, dumps]), folders, dumps };
}
