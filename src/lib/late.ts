import { LANGS } from "@/words";

/** What is being written; see src/state/draft.ts. */
export const DRAFT_KEY = "dumpster:draft";
/** How many times in a row this tab has loaded the page again because a part of it got lost. */
const TRIES_KEY = "dumpster:tries";

const WORDS = Object.fromEntries(Object.entries(LANGS).map(([lang, { words }]) => [lang, words.late]));

/**
 * Runs before anything else in the page, right after the language is known; scripts/headers.mjs puts it there. Until the app's own scripts
 * are in, no button does anything, and one that gets lost on a bad connection would leave it like that.
 * So this loads the page again (what did arrive is not fetched twice), keeps the words typed meanwhile,
 * and says what is going on. On a first visit it also lets the scripts go before the letters: on a slow line
 * those would hold up every button for seconds (see [data-first] in app.css).
 */
export const LATE_SCRIPT = `(function(){var h=document.documentElement,box,old,lost,before;if(!(navigator.serviceWorker||{}).controller)h.dataset.first="1";
function tries(n){try{if(n)sessionStorage.setItem("${TRIES_KEY}",n);return +sessionStorage.getItem("${TRIES_KEY}")||0}catch(e){return 9}}
function say(what,again){if(h.dataset.running||old||location.pathname!=="/")return;var w=${JSON.stringify(WORDS)}[h.lang];
if(!box){box=document.createElement("div");box.id="late";box.setAttribute("role","status");h.appendChild(box)}
box.textContent=w[what];if(again){var b=document.createElement("button");b.type="button";b.textContent=w.again;b.onclick=function(){location.reload()};box.appendChild(b)}}
addEventListener("error",function(e){if(e.target.tagName==="SCRIPT"&&!lost){lost=1;say("opening");var n=tries();
setTimeout(function(){if(h.dataset.running)return;if(n<3){tries(n+1);location.reload()}else say("slow",1)},(n+1)*1000)}
else if(e.error instanceof SyntaxError&&/_next/.test(e.filename)){say("old");old=1}},true);
addEventListener("input",function(e){if(h.dataset.running||e.target.tagName!=="TEXTAREA")return;
try{var d=JSON.parse(localStorage.getItem("${DRAFT_KEY}"))||{};if(before===undefined)before=d.text?d.text+"\\n":"";d.text=before+e.target.value;localStorage.setItem("${DRAFT_KEY}",JSON.stringify(d))}catch(x){}});
setTimeout(function(){say("opening")},2500);setTimeout(function(){say("slow",1)},10000)})()`;

/** The app is here, and its buttons work. */
export function arrived(): void {
  document.documentElement.dataset.running = "1";
  // the remembered theme goes on first, so only its letters are fetched
  requestAnimationFrame(() => delete document.documentElement.dataset.first);
  document.getElementById("late")?.remove();
  try {
    sessionStorage.removeItem(TRIES_KEY);
  } catch {
    // then it was never counted either
  }
}
