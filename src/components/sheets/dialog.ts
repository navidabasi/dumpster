import { type RefObject, useLayoutEffect, useRef } from "react";

const FOCUSABLE = 'button:not(:disabled), a[href], input:not(:disabled), textarea:not(:disabled), [tabindex="0"]';

/**
 * Keeps the keyboard inside a dialog and gives focus back when it closes. Something marked
 * `data-first` gets focus when it opens; otherwise the dialog itself does. A dialog that stays on
 * the page while closed says when it is open, and what it holds if that can change.
 */
export function useDialog<T extends HTMLElement>(open = true, holds?: unknown): RefObject<T | null> {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node || !open) return;
    const before = document.activeElement;
    (node.querySelector<HTMLElement>("[data-first]") ?? node).focus({ preventScroll: true });

    function onKey(event: KeyboardEvent) {
      if (event.key !== "Tab" || !node) return;
      const all = [...node.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((item) => item.offsetParent !== null);
      if (!all.length) return;
      const [first, last] = [all[0], all[all.length - 1]];
      const at = document.activeElement;
      if (event.shiftKey ? at === first || at === node : at === last) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
    }
    node.addEventListener("keydown", onKey);
    return () => {
      node.removeEventListener("keydown", onKey);
      const at = document.activeElement;
      const free = !at || at === document.body || node.contains(at);
      if (free && before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true });
    };
  }, [open, holds]);
  return ref;
}
