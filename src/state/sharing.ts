import { remote } from "@/data";
import { codeOf } from "@/data/errors";
import { change, send } from "@/data/outbox";
import { type Dump, type Folder, isMine, type Person } from "@/data/types";
import { isTheme } from "@/lib/themes";
import { openGate } from "./account";
import { wordsFor, wordsNow } from "./lang";
import { ask, say, showSift } from "./nav";
import { getState, setState } from "./store";
import { wear } from "./theme";

const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
const complain = (error: unknown): void => say(wordsFor(error));

// The part behind the # never leaves the browser by itself: no server on the way, and no chat app that looks the
// address up, gets to see it.
export const linkTo = (code: string): string => `${location.origin}/#see=${code}`;
const inviteTo = (code: string): string => `${location.origin}/#join=${code}`;

// ---- a link to one dump

/** Resolves with what went wrong, if anything did. */
export async function turnLink(dump: Dump, on: boolean): Promise<string | null> {
  try {
    await send(); // the account may not have it yet
    await (await remote()).share(dump.id, on);
    await send();
    return null;
  } catch (error) {
    return wordsFor(error);
  }
}

export function askTurnOff(dump: Dump): void {
  const t = wordsNow().link;
  ask({
    title: t.offAsk,
    body: t.offBody,
    label: t.offYes,
    icon: "x",
    back: "link",
    yes: () => {
      setState({ sheet: "link", about: dump.id });
      void turnLink(dump, false).then((trouble) => trouble && say(trouble));
    },
  });
}

// ---- a folder with others in it

export const nameOf = ({ name }: Person): string => name || wordsNow().people.someone;

/** "sara and ali" */
export function others(folder: Folder): string {
  const uid = getState().account?.uid;
  return wordsNow().people.names((folder.people ?? []).filter((person) => person.uid !== uid).map(nameOf));
}

export const hoursLeft = (closes: number): number => Math.max(0, Math.ceil((closes - Date.now()) / 3_600_000));

/** Resolves with the address to send to someone, or with what went wrong. */
export async function makeInvite(folder: Folder): Promise<{ link?: string; trouble?: string }> {
  try {
    await send();
    return { link: inviteTo(await (await remote()).invite(folder.id)) };
  } catch (error) {
    return { trouble: wordsFor(error) };
  }
}

/** Who someone is in a folder, and what they wrote there. */
export const showPerson = (folder: string | null, uid: string): void =>
  setState({ sheet: "person", about: folder, whose: uid });

export const showPeople = (folder: Folder): void => setState({ sheet: "people", about: folder.id });

export function askTakeOut(folder: Folder, person: Person): void {
  const t = wordsNow().people;
  ask({
    title: t.takeOutAsk(nameOf(person)),
    body: t.takeOutBody,
    label: t.takeOutYes,
    no: wordsNow().join.no,
    icon: "exit",
    back: "people",
    yes: () => {
      showPeople(folder);
      change({ do: "takeOut", id: folder.id, who: person.uid }).catch(complain);
    },
  });
}

export function askStopSharing(folder: Folder): void {
  const t = wordsNow().people;
  ask({
    title: t.stopAsk(folder.name),
    body: t.stopBody(others(folder)),
    label: t.stopYes,
    no: t.keepSharing,
    icon: "nofolder",
    back: "people",
    yes: () => {
      showPeople(folder);
      change({ do: "closeFolder", id: folder.id }).catch(complain);
    },
  });
}

export const keepSharing = (folder: Folder): void => void change({ do: "openFolder", id: folder.id }).catch(complain);

export function askLeave(folder: Folder): void {
  const t = wordsNow().people;
  ask({
    title: t.leaveAsk(folder.name),
    body: t.leaveBody,
    label: t.leaveYes,
    no: t.stay,
    icon: "exit",
    back: "people",
    yes: () => {
      if (getState().sift === folder.id) showSift(null);
      setState({ sheet: null });
      change({ do: "leaveFolder", id: folder.id }).catch(complain);
    },
  });
}

/** Folders of others that close soon, and whether this phone has said so. */
const TOLD_KEY = "dumpster:told";
let told: string[] | null = null;
const mark = ({ id, closes }: Folder): string => `${id} ${closes}`;

export function mustTell(folder: Folder): boolean {
  if (!folder.closes || isMine(folder)) return false;
  try {
    told ??= JSON.parse(localStorage.getItem(TOLD_KEY) ?? "[]") as string[];
  } catch {
    told = []; // private browsing: once in each visit
  }
  return !told.includes(mark(folder));
}
export function markTold(folder: Folder): void {
  told = [...(told ?? []), mark(folder)].slice(-20);
  try {
    localStorage.setItem(TOLD_KEY, JSON.stringify(told));
  } catch {
    // see above
  }
}

// ---- someone opened a link

/** The whole page is that one dump, in the theme of whoever wrote it. Whoever is signed in here has no part in it. */
export async function visit(code: string): Promise<void> {
  setState({ visit: "opening", view: "timeline" });
  try {
    const { body, date, theme, photos } = await (await remote()).see(code);
    if (isTheme(theme)) wear(theme);
    const dump: Dump = {
      id: "seen",
      by: "link",
      body,
      date,
      createdAt: 0,
      fav: false,
      folderId: null,
      photos: photos.map((photo, k) => ({ ...photo, path: `seen/${code}/${k}` })),
    };
    setState({ visit: "open", dumps: [dump] });
  } catch (error) {
    const why = codeOf(error);
    setState({ visit: why });
    if (why !== "gone") addEventListener("online", () => location.reload(), { once: true });
  }
}

/** From somebody's dump into the app itself. A new page, so nothing of the visit stays. */
export function goOwn(): void {
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- the reload is the point
  location.href = `${location.origin}/`;
}

// ---- someone opened an invite

/** Kept while they make an account. `yes` means they have said so already. */
const INVITE_KEY = "dumpster:invite";
type Invite = { code: string; yes: boolean; until: number };

export function keepInvite(code: string, yes = false): void {
  try {
    const invite: Invite = { code, yes, until: Date.now() + 24 * 3_600_000 };
    localStorage.setItem(INVITE_KEY, JSON.stringify(invite));
  } catch {
    // private browsing: they open the link again once they are signed in
  }
}
function takeInvite(): Invite | null {
  try {
    const invite = JSON.parse(localStorage.getItem(INVITE_KEY) ?? "null") as Invite | null;
    localStorage.removeItem(INVITE_KEY);
    return invite && invite.until > Date.now() ? invite : null;
  } catch {
    return null;
  }
}

/** Runs once we know who is here. */
export async function readInvite(): Promise<void> {
  const invite = takeInvite();
  if (!invite) return;
  if (invite.yes && getState().account) return join(invite.code);
  try {
    const { folder, by } = await (await remote()).invited(invite.code);
    while (getState().sheet || getState().gate) await pause(300);
    setState({ sheet: "join", invite: { code: invite.code, folder, by } });
  } catch (error) {
    if (codeOf(error) !== "old-invite") keepInvite(invite.code, invite.yes);
    complain(error);
  }
}

export async function join(code: string): Promise<void> {
  setState({ sheet: null });
  if (!getState().account) {
    keepInvite(code, true);
    return openGate();
  }
  try {
    const id = await (await remote()).join(code);
    await send();
    // the greeting is still going on for someone who just made an account
    for (let k = 0; k < 50 && (getState().gate || !getState().folders.some((each) => each.id === id)); k++)
      await pause(200);
    if (!getState().folders.some((each) => each.id === id)) return;
    if (getState().sift !== id) showSift(id);
    setState({ sheet: "people", about: id });
  } catch (error) {
    if (codeOf(error) === "offline" || codeOf(error) === "unreachable") keepInvite(code, true);
    complain(error);
  }
}
