import { askBio, fits, makeBio, newLock, readLock, writeLock } from "@/lib/lock";
import { getState, setState } from "./store";

/** Someone who only looks something up in another app doesn't have to unlock again. */
const AWAY = 60_000;

const page = (): DOMStringMap => document.documentElement.dataset;
const isVisitor = (): boolean => location.hash.startsWith("#see=");

/** Takes over from the script in the page's head. */
export function restoreLock(): () => void {
  const lock = isVisitor() ? null : readLock();
  setState({ lock: lock && { bio: Boolean(lock.bio) }, locked: lock !== null });
  let left = 0;
  // covered as soon as it is out of sight: phones take a picture then, for the list of open apps
  const onLook = () => {
    const { lock: on, locked } = getState();
    if (!on || locked) return;
    if (document.hidden) {
      left = Date.now();
      page().locked = "1";
    } else if (Date.now() - left > AWAY) shut();
    else delete page().locked;
  };
  document.addEventListener("visibilitychange", onLook);
  return () => document.removeEventListener("visibilitychange", onLook);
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
