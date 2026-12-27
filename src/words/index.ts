import { en, type Words } from "./en";
import { fa } from "./fa";

/** Every language of the app: which way it runs, what it calls itself, and its words. */
export const LANGS = {
  en: { dir: "ltr", name: "English", words: en },
  fa: { dir: "rtl", name: "فارسی", words: fa },
} as const;

export type { Words };
export type Lang = keyof typeof LANGS;
export const isLang = (name: string): name is Lang => Object.keys(LANGS).includes(name);

export const LANG_KEY = "dumpster:lang";

const DIRS = Object.fromEntries(Object.entries(LANGS).map(([lang, { dir }]) => [lang, dir]));

/**
 * Runs in the page's head, before anything is drawn: the language they picked, or else the first one
 * their browser asks for that we have. The page is built in English, so any other one stays hidden
 * until the app has put it on, like a theme does.
 */
export const LANG_SCRIPT = `try{var d=${JSON.stringify(DIRS)},h=document.documentElement,l=null;try{l=localStorage.getItem(${JSON.stringify(LANG_KEY)})}catch(e){}if(!d[l])l=navigator.languages.map(function(x){return x.split("-")[0]}).filter(function(x){return d[x]})[0]||"en";h.lang=l;h.dir=d[l];if(l!=="en")h.dataset.booting="1"}catch(e){}`;
