import { useEffect, useSyncExternalStore } from "react";
import { backend } from "@/data";

// Saved photos are stored by path; an <img> needs an address. Addresses are looked up once, when a
// photo is first shown, and forgotten on sign out.

const addresses = new Map<string, string>();
const asked = new Set<string>();
const ours = new Set<string>();
const listeners = new Set<() => void>();

function set(path: string, url: string): void {
  addresses.set(path, url);
  listeners.forEach((listener) => listener());
}

async function look(path: string): Promise<void> {
  if (asked.has(path) || addresses.has(path)) return;
  asked.add(path);
  try {
    const url = await (await backend()).fileUrl(path);
    if (asked.has(path)) set(path, url);
  } catch {
    // offline, most likely: ask again next time it is shown
  }
  asked.delete(path);
}

/** Uses a photo we just sent, so it does not have to be downloaded again. */
export function showPhotoFrom(path: string, blob: Blob | undefined): void {
  if (!blob || addresses.has(path)) return;
  const url = URL.createObjectURL(blob);
  ours.add(url);
  set(path, url);
}

export function forgetPhotos(): void {
  ours.forEach((url) => URL.revokeObjectURL(url));
  ours.clear();
  asked.clear();
  addresses.clear();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function usePhotoUrl(path: string | null): string | undefined {
  const url = useSyncExternalStore(
    subscribe,
    () => (path ? addresses.get(path) : undefined),
    () => undefined,
  );
  useEffect(() => {
    if (!path || url) return;
    void look(path);
    const again = () => void look(path);
    window.addEventListener("online", again);
    return () => window.removeEventListener("online", again);
  }, [path, url]);
  return url;
}
