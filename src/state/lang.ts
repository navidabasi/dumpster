import { codeOf } from "@/data/errors";
import { fromIso } from "@/lib/dates";
import { isLang, type Lang, LANG_KEY, LANGS, type Words } from "@/words";
import { getState, setState, useApp } from "./store";

/** What the app says, in the language it is in. This one is for components. */
export const useWords = (): Words => LANGS[useApp((s) => s.lang)].words;
export const wordsNow = (): Words => LANGS[getState().lang].words;

export const wordsFor = (error: unknown): string => wordsNow().trouble[codeOf(error)];

/** The month on screen is one of the language's own calendar. */
function putOn(lang: Lang): void {
  const [year, month] = LANGS[lang].words.dates.calendar.split(fromIso(getState().pickDay));
  setState({ lang, ym: [year, month], pop: null });
}

/** Takes over what the script in the page's head decided. */
export function restoreLang(): void {
  const { lang } = document.documentElement;
  if (isLang(lang) && lang !== getState().lang) putOn(lang);
}

export function pickLang(lang: Lang): void {
  document.documentElement.lang = lang;
  document.documentElement.dir = LANGS[lang].dir;
  putOn(lang);
  try {
    localStorage.setItem(LANG_KEY, lang);
  } catch {
    // private browsing: the choice lasts until the tab closes
  }
}
