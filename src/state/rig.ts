import type { StageHandle } from "@/lib/stage";

/** The live page elements that moves and animations reach for. Not state: nothing renders from it. */
export const rig: {
  root: HTMLElement | null;
  stage: StageHandle | null;
  /** The default theme is one long page: 0 is the composer, 1 the newest dump, and so on. */
  section: number;
} = { root: null, stage: null, section: 0 };

export const find = <T extends Element = HTMLElement>(selector: string): T | null =>
  rig.root?.querySelector<T>(selector) ?? null;

export const calm = (): boolean => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Position of the app on screen, and how much it is scaled (1 unless someone zoomed it). */
export function frame(root: HTMLElement): { box: DOMRect; zoom: number } {
  const box = root.getBoundingClientRect();
  return { box, zoom: box.width / root.offsetWidth || 1 };
}
