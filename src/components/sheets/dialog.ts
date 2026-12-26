import { type RefObject, useEffect, useRef } from "react";

const FOCUSABLE = 'button:not(:disabled), a[href], input:not(:disabled), textarea:not(:disabled), [tabindex="0"]';

/**
 * Keeps the keyboard inside a dialog and gives focus back when it closes. Something marked
 * `data-first` gets focus when it opens; otherwise the dialog itself does.
 */
export function useDialog<T extends HTMLElement>(): RefObject<T | null> {
  const ref = useRef<T>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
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
      if (before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true });
    };
  }, []);
  return ref;
}
