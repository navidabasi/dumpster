import { closeGate } from "./account";
import { closePhoto, closeSheet, move, stepPhoto, turnPage } from "./nav";
import { find } from "./rig";
import { getState, isPage, setState } from "./store";

/** Closes whatever is on top. Says whether there was anything. */
function closeTop(): boolean {
  const s = getState();
  if (s.sheet) closeSheet();
  else if (s.pop) setState({ pop: null });
  else if (s.gate) closeGate();
  else if (s.edit) setState({ edit: null });
  else if (s.photo !== null) closePhoto();
  else if (s.selecting) setState({ selecting: false, chosen: {} });
  else return false;
  return true;
}

export function onKey(event: KeyboardEvent): void {
  const s = getState();
  if (s.hello) return;
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
    event.preventDefault();
    if (!s.gate && s.photo === null) setState({ sheet: "search", ask: null, pop: null });
    return;
  }
  if (event.key === "Escape") {
    if (closeTop()) event.preventDefault();
    return;
  }
  const { target } = event;
  const typing = target instanceof HTMLElement && /INPUT|TEXTAREA/.test(target.tagName);
  if (typing || s.gate || s.sheet || s.pop || event.metaKey || event.ctrlKey || event.altKey) return;

  const viewing = s.photo !== null;
  if (viewing && (event.key === "ArrowRight" || event.key === "ArrowLeft")) {
    stepPhoto(event.key === "ArrowRight" ? 1 : -1);
    return;
  }
  if (event.key.toLowerCase() === "l" && s.view === "timeline") {
    const heart = viewing ? ".vlike" : isPage(s) ? '.shell [data-on="1"] .heartKey' : ".acts .heartKey";
    find(heart)?.click();
    return;
  }
  const by = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
  if (!by || viewing || s.view === "month") return;
  if (isPage(s)) {
    event.preventDefault();
    turnPage(by);
  } else if (s.view === "timeline") {
    event.preventDefault();
    move(by);
  }
}
