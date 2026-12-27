import { askBio, fits, makeBio, newLock, readLock, writeLock } from "@/lib/lock";
import { getState, setState } from "./store";

/** On some phones choosing a photo is another app. Whoever comes back from it this soon goes on where they were. */
const CHOOSING = 60_000;

const page = (): DOMStringMap => document.documentElement.dataset;
const isVisitor = (): boolean => location.hash.startsWith("#see=");

/** Takes over from the script in the page's head. */
export function restoreLock(): () => void {
  const lock = isVisitor() ? null : readLock();
  setState({ lock: lock && { bio: Boolean(lock.bio) }, locked: lock !== null });
  let choosing = false;
  /** When it went out of sight. */
  let left: number | null = null;
  const onPress = ({ target }: Event) => {
    choosing = target instanceof HTMLInputElement && target.type === "file";
  };
  const onChosen = () => {
    choosing = false;
  };
  const onLook = () => {
    const { lock: on, locked } = getState();
    const since = left;
    left = document.hidden ? Date.now() : null;
    if (!on || locked) return;
    if (document.hidden) {
      // shut on the way out: phones take a picture then, for the list of open apps
      if (choosing) page().locked = "1";
      else shut();
      return;
    }
    // no `since`: an iPhone may stop the app before it hears that it is leaving, and say so afterwards
    if (since === null || (choosing && Date.now() - since > CHOOSING)) shut();
    else delete page().locked;
  };
  document.addEventListener("visibilitychange", onLook);
  document.addEventListener("click", onPress, true);
  document.addEventListener("change", onChosen, true);
  document.addEventListener("cancel", onChosen, true);
  return () => {
    document.removeEventListener("visibilitychange", onLook);
    document.removeEventListener("click", onPress, true);
    document.removeEventListener("change", onChosen, true);
    document.removeEventListener("cancel", onChosen, true);
  };
}

function shut(): void {
  page().locked = "1";
  (document.activeElement as HTMLElement | null)?.blur();
  setState({ locked: true });
}

function unlock(): void {
  delete page().locked;
  setState({ locked: false });
}

export async function openWithCode(code: string): Promise<boolean> {
  const right = await fits(code);
  if (right) unlock();
  return right;
}

export async function openWithBio(): Promise<boolean> {
  const { bio } = readLock() ?? {};
  const right = bio !== undefined && (await askBio(bio));
  if (right) unlock();
  return right;
}

/** Says whether it is on now. */
export async function lockWith(code: string): Promise<boolean> {
  const kept = writeLock(await newLock(code));
  if (kept) setState({ lock: { bio: false } });
  return kept;
}

/** Turns Face ID or the fingerprint on, next to the code. */
export async function addBio(): Promise<boolean> {
  const bio = await makeBio();
  const lock = readLock();
  if (!bio || !lock) return false;
  writeLock({ ...lock, bio });
  setState({ lock: { bio: true } });
  return true;
}
export function dropBio(): void {
  const lock = readLock();
  if (lock) writeLock({ ...lock, bio: undefined });
  setState({ lock: { bio: false } });
}

/** The lock guards an account on this phone, and goes with it. */
export function removeLock(): void {
  writeLock(null);
  setState({ lock: null });
  unlock();
}
