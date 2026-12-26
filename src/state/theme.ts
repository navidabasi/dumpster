import { backend } from "@/data";
import { readTheme, type SavedTheme, THEME_KEY } from "@/lib/theme-storage";
import { type ThemeName, THEMES } from "@/lib/themes";
import { getState, setState } from "./store";

/** The page behind the app, which shows around the notch and while loading, takes the theme's colour too. */
function paint(name: ThemeName): void {
  const { bg } = THEMES[name];
  document.documentElement.style.backgroundColor = bg;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", bg);
}

function putOn(name: ThemeName): void {
  setState({ theme: name, selecting: false, chosen: {}, edit: null, pop: null });
  paint(name);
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
  const { account, profile } = getState();
  if (account && profile)
    void backend()
      .then((b) => b.saveTheme(account.uid, name))
      .catch(() => {});
}

/** The account remembers a theme from another device. */
export function adoptTheme(name: ThemeName): void {
  if (getState().theme !== name) putOn(name);
}
