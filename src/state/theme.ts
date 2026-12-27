import { change } from "@/data/outbox";
import { readTheme, type SavedTheme, THEME_KEY } from "@/lib/theme-storage";
import { type ThemeName, THEMES } from "@/lib/themes";
import { calm } from "./rig";
import { getState, setState } from "./store";

/** The page behind the app, which shows around the notch and while loading, takes the theme's colour too. */
function paint(name: ThemeName): void {
  const { bg, floor } = THEMES[name];
  document.documentElement.style.backgroundColor = bg;
  document.documentElement.style.setProperty("--floor", floor);
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", bg);
}

/** Only for this visit: someone else's dump comes in the theme they wrote it in. */
export function wear(name: ThemeName): void {
  setState({ theme: name, selecting: false, chosen: {}, edit: null, pop: null });
  paint(name);
}

function putOn(name: ThemeName): void {
  wear(name);
  try {
    localStorage.setItem(THEME_KEY, JSON.stringify({ name, bg: THEMES[name].bg } satisfies SavedTheme));
  } catch {
    // private browsing: the choice lasts until the tab closes
  }
}

/** Puts the remembered theme on before the first paint. */
export function restoreTheme(): void {
  const name = readTheme();
  setState({ theme: name });
  paint(name);
  // two frames later the colours are in place, and showing the page can't set off a fade from the old ones
  requestAnimationFrame(() => requestAnimationFrame(() => delete document.documentElement.dataset.booting));
}

export function pickTheme(name: ThemeName): void {
  putOn(name);
  saveTheme();
}

/** The account remembers the theme that is on. */
export function saveTheme(): void {
  const { account, profile, theme } = getState();
  if (account) change({ do: "theme", name: profile?.displayName ?? account.name, theme }).catch(() => {});
}

/** Which account still has to choose its theme. Stored, so closing the tab doesn't lose the question. */
const NEW_KEY = "dumpster:new";

export function letChoose(uid: string): void {
  setState({ picking: true });
  try {
    localStorage.setItem(NEW_KEY, uid);
  } catch {
    // private browsing: asked in this tab or not at all
  }
}

export function stillPicking(uid: string): boolean {
  try {
    return localStorage.getItem(NEW_KEY) === uid;
  } catch {
    return false;
  }
}

/** Chosen: once the card is down, it comes back as the menu, to show where the themes live from now on. */
export function donePicking(): void {
  setState({ sheet: null });
  try {
    localStorage.removeItem(NEW_KEY);
  } catch {
    // nothing was stored either
  }
  setTimeout(() => getState().picking && setState({ picking: false, sheet: "hint" }), calm() ? 0 : 320);
}

/** The account remembers a theme from another device. */
export function adoptTheme(name: ThemeName): void {
  if (getState().theme !== name) putOn(name);
}
