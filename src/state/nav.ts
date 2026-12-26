import { isoDay } from "@/lib/dates";
import { afterMove, beforeMove } from "./motion";
import { calm, find, frame, rig } from "./rig";
import { type Ask, getState, isPage, setState, shown, type State, type View } from "./store";
import { donePicking } from "./theme";

const ORDER: Record<View, number> = { write: 0, timeline: 1, month: 2 };

/** Goes somewhere: a view, a dump, a filter, a month. Everything that animates passes through here. */
export function go(change: Partial<State>): void {
  const s = getState();
  const to = change.view ?? s.view;
  const away = ORDER[to] - ORDER[s.view] || (change.i === undefined ? 0 : change.i - s.i);
  const dir = away < 0 ? -1 : 1;
  beforeMove(s, to, dir);
  setState({ flip: s.flip + 1, edit: null, dir, ...change });
}

// ---- the default theme's long page

let arriving: ReturnType<typeof setTimeout> | undefined;
let checking: ReturnType<typeof setInterval> | undefined;

/** The section the page is on its way to, until it gets there. */
let heading: number | null = null;

/** Arrived, or someone took over the scrolling: don't pull them back to where we were going. */
export function letGo(): void {
  clearInterval(checking);
  heading = null;
}

/** One dump up or down, counted from where the page is going, so quick key presses all count. */
export const turnPage = (by: number): void => scrollToSection(false, Math.max(0, (heading ?? rig.section) + by));

/** Further than this many windows, the page jumps most of the way instead of flying past everything. */
const FAR = 14;

/** Scrolls a section into the light: 0 is the composer, 1 the first dump. */
export function scrollToSection(jump: boolean, section?: number): void {
  const s = getState();
  const page = find("[data-scroll]");
  if (!page || !isPage(s)) return;
  const all = page.querySelectorAll<HTMLElement>("[data-secn]");
  const want = section ?? (s.view === "timeline" ? s.i + 1 : 0);
  const node = all[Math.max(0, Math.min(all.length - 1, want))];
  if (!node) return;

  const goal = () => Math.min(page.scrollHeight - page.clientHeight, Math.max(0, node.offsetTop - 58));
  const go = (top: number, behavior: ScrollBehavior) => page.scrollTo({ top, behavior });
  const far = goal() - page.scrollTop;
  if (jump || calm()) {
    go(goal(), "instant");
  } else {
    if (Math.abs(far) > page.clientHeight * FAR) go(goal() - Math.sign(far) * page.clientHeight * 2, "instant");
    go(goal(), "smooth");
  }

  // Browsers drop a smooth scroll when the page changes under it, and dumps get their real height
  // only when they come near. So once it has come to rest, make sure this is the place.
  letGo();
  heading = Number(node.dataset.secn);
  let before = -1;
  let rounds = 0;
  checking = setInterval(() => {
    const there = Math.abs(page.scrollTop - goal()) < 6;
    if (there || !node.isConnected || ++rounds > 30) return letGo();
    if (page.scrollTop === before) go(goal(), "instant");
    before = page.scrollTop;
  }, 200);
}

/** The engine tells us which card the light is on; the state follows once it has settled there. */
export function lightIsOn(card: number): void {
  const node = rig.root?.querySelectorAll("[data-card]")[card]?.closest<HTMLElement>("[data-secn]");
  if (!node) return;
  const section = Number(node.dataset.secn);
  rig.section = section;
  clearTimeout(arriving);
  arriving = setTimeout(() => {
    const s = getState();
    if (!isPage(s) || s.view === "month" || s.photo !== null) return;
    const view = section ? "timeline" : "write";
    const i = section ? Math.min(section - 1, Math.max(0, shown(s).length - 1)) : s.i;
    if (s.view !== view || s.i !== i) setState({ view, i });
  }, 240);
}

/** Long words scroll in their own box first; only at its end does the page move on. */
function scrollsInside(target: EventTarget | null, by: number): boolean {
  const box = target instanceof Element ? target.closest("textarea, .curBody, .dugBody") : null;
  if (!box || box.scrollHeight <= box.clientHeight + 1) return false;
  return by > 0 ? box.scrollTop + box.clientHeight < box.scrollHeight - 1 : box.scrollTop > 0;
}

const wheel = { sum: 0, until: 0 };

/** One notch of the wheel moves one dump. */
export function onPageWheel(event: WheelEvent): void {
  const s = getState();
  const target = event.target as Element;
  const page = find("[data-scroll]");
  if (!page || !isPage(s) || s.sheet || s.gate || s.pop || s.view === "month" || event.ctrlKey) return;
  if (!target.closest("[data-scroll]")) return;
  const lit = page.querySelector<HTMLElement>('[data-on="1"]');
  // a dump taller than the window scrolls like any other page
  if (!lit || lit.offsetHeight > page.clientHeight + 40) return letGo();
  if (scrollsInside(target, event.deltaY)) return;
  event.preventDefault();
  const time = Date.now();
  if (time < wheel.until) return;
  wheel.sum += event.deltaY;
  if (Math.abs(wheel.sum) < 40) return;
  const by = wheel.sum > 0 ? 1 : -1;
  wheel.sum = 0;
  wheel.until = time + 700;
  turnPage(by);
}

const onOneDump = (s: State): boolean =>
  !isPage(s) && s.view === "timeline" && !s.sheet && !s.gate && !s.pop && s.photo === null && !s.edit;

/** The same in the other themes, where the timeline shows one dump at a time. */
export function onTimelineWheel({ target, deltaY }: WheelEvent): void {
  const time = Date.now();
  if (!onOneDump(getState()) || time < wheel.until || scrollsInside(target, deltaY)) return;
  wheel.sum += deltaY;
  if (Math.abs(wheel.sum) <= 60) return;
  move(wheel.sum > 0 ? 1 : -1);
  wheel.sum = 0;
  wheel.until = time + 650;
}

let finger: { x: number; y: number; inside: boolean } | null = null;

export function onTouchStart({ touches, target }: TouchEvent): void {
  if (target instanceof Element && target.closest(".rise")) return; // dragging a card, not the timeline
  const [touch] = touches;
  const inside = scrollsInside(target, 1) || scrollsInside(target, -1);
  finger = touches.length === 1 ? { x: touch.clientX, y: touch.clientY, inside } : null;
}

/** On a phone, swiping up or down goes to the next or previous dump. */
export function onTouchEnd({ changedTouches }: TouchEvent): void {
  const start = finger;
  finger = null;
  if (!start || start.inside || !onOneDump(getState())) return;
  const dx = changedTouches[0].clientX - start.x;
  const dy = changedTouches[0].clientY - start.y;
  if (Math.abs(dy) > 60 && Math.abs(dy) > Math.abs(dx) * 1.5) move(dy < 0 ? 1 : -1);
}

// ---- after every change

const last: { theme: State["theme"] | null; page: boolean; flip: number; view: View } = {
  theme: null,
  page: false,
  flip: 0,
  view: "write",
};

/** Runs after React has put a new state on the page. */
export function settle(s: State): void {
  const moved = s.flip !== last.flip;
  const from = last.view;
  if (isPage(s) && s.view !== "month") {
    // coming from another theme; the very first time, the page starts at the top by itself
    if (last.theme && !last.page) requestAnimationFrame(() => scrollToSection(true));
    else if (moved) requestAnimationFrame(() => scrollToSection(from === "month"));
  }
  if (moved && last.theme === s.theme) afterMove(s, from);
  last.theme = s.theme;
  last.page = isPage(s);
  last.flip = s.flip;
  last.view = s.view;
  rig.stage?.touch();
}

// ---- places to go

const CALM_PLACE = { pop: null, selecting: false, chosen: {} } satisfies Partial<State>;

export function goWrite(): void {
  go({ view: "write", ...CALM_PLACE });
  if (isPage(getState())) scrollToSection(false, 0);
}

export function goTimeline(): void {
  const s = getState();
  const stay = !s.sift && (!isPage(s) || rig.section > 0);
  go({ view: "timeline", sift: null, i: stay ? s.i : 0, ...CALM_PLACE });
}

/** Out of the default theme's calendar, back to wherever the page was. */
export function leaveCalendar(): void {
  if (getState().sift || rig.section) goTimeline();
  else go({ view: "write", ...CALM_PLACE });
}

/** The calendar, opened on a day that has something in it if there is one. */
export function goMonth(): void {
  const s = getState();
  const month = isoDay(new Date(s.ym[0], s.ym[1], 1)).slice(0, 7);
  const kept = s.pickDay.startsWith(month) && s.dumps.some((dump) => dump.date === s.pickDay);
  const pickDay = kept ? s.pickDay : (s.dumps.find((dump) => dump.date.startsWith(month))?.date ?? s.pickDay);
  go({ view: "month", pickDay, ...CALM_PLACE });
}

export function showMonth(year: number, month: number): void {
  const first = isoDay(new Date(year, month, 1));
  const pickDay = getState().dumps.find((dump) => dump.date.startsWith(first.slice(0, 7)))?.date ?? first;
  const [y, m] = first.split("-").map(Number);
  go({ ym: [y, m - 1], pickDay, ...CALM_PLACE });
}

export const showDump = (id: string): void => {
  const i = getState().dumps.findIndex((dump) => dump.id === id);
  if (i >= 0) go({ view: "timeline", sift: null, i });
};

export function showSift(sift: string | null): void {
  const s = getState();
  go({
    view: "timeline",
    sift: sift !== null && s.sift === sift ? null : sift,
    i: 0,
    pop: null,
    selecting: false,
    chosen: {},
  });
}

export function move(by: number): void {
  const s = getState();
  const next = s.i + by;
  if (next < 0) go({ view: "write" });
  else if (next < shown(s).length) go({ i: next });
}

// ---- dialogs

export const ask = (question: Ask): void => setState({ sheet: "confirm", ask: question });

export function closeSheet(): void {
  const { sheet, picking } = getState();
  if (sheet === "looks" && picking) return donePicking();
  setState(({ ask: question }) =>
    question?.back ? { sheet: question.back, ask: null } : { sheet: null, ask: null, query: "", filing: null },
  );
}

let noticeTimer: ReturnType<typeof setTimeout> | undefined;

/** Says one short thing, and takes it back after a while. */
export function say(notice: string, ms = 5000): void {
  clearTimeout(noticeTimer);
  setState({ notice });
  if (notice) noticeTimer = setTimeout(() => setState({ notice: "" }), ms);
}

// ---- the photo viewer

export function openPhoto(k: number, from: Element | null): void {
  let fly: State["from"] = null;
  const { root } = rig;
  if (from && root) {
    const at = from.getBoundingClientRect();
    const { box, zoom } = frame(root);
    const width = root.offsetWidth;
    const height = root.offsetHeight;
    const phone = width <= 760;
    fly = {
      x: `${Math.round((at.left + at.width / 2 - box.left) / zoom - width / 2)}px`,
      y: `${Math.round((at.top + at.height / 2 - box.top) / zoom - (height - (phone ? 196 : 148)) / 2)}px`,
      scale: Number((at.width / zoom / Math.min(width * (phone ? 0.86 : 0.6), (height - 250) * 1.2)).toFixed(3)),
    };
  }
  setState({ photo: k, from: fly, zoomed: false, leaving: false });
  setTimeout(() => find(".vclose")?.focus({ preventScroll: true }), 60);
}

export function closePhoto(): void {
  setState({ leaving: true, zoomed: false });
  setTimeout(() => setState({ photo: null, leaving: false, from: null }), 260);
}

export function stepPhoto(by: number): void {
  const s = getState();
  const total = shown(s)[s.i]?.photos.length ?? 0;
  const next = (s.photo ?? 0) + by;
  setState(next < 0 || next >= total ? { zoomed: false } : { photo: next, zoomed: false, from: null });
}
