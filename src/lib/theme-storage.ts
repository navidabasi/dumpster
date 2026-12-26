import { DEFAULT_THEME, isTheme, type ThemeName } from "./themes";

export const THEME_KEY = "dumpster:theme";

/** The name, and its background so the page can take that colour before the app is there. */
export type SavedTheme = { name: ThemeName; bg: string };

export function readTheme(): ThemeName {
  try {
    const saved = JSON.parse(localStorage.getItem(THEME_KEY) ?? "null") as Partial<SavedTheme> | null;
    return isTheme(saved?.name) ? saved.name : DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}

/**
 * Runs in the page's head, before anything is drawn. The page is built in the default theme; for
 * anyone who picked another one it stays hidden, on that theme's colour, until the app has put it on.
 */
export const THEME_SCRIPT = `try{var t=JSON.parse(localStorage.getItem(${JSON.stringify(THEME_KEY)}));if(t&&t.name!==${JSON.stringify(DEFAULT_THEME)}){document.documentElement.dataset.booting="1";document.documentElement.style.backgroundColor=t.bg}}catch(e){}`;
