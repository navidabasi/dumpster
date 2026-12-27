import { goMonth, goWrite, tapTimeline } from "@/state/nav";
import { useWords } from "@/state/lang";
import { goOwn } from "@/state/sharing";
import { type State, useApp } from "@/state/store";
import type { Words } from "@/words";

const TABS = [
  { view: "write", go: goWrite },
  { view: "timeline", go: tapTimeline },
  { view: "month", go: goMonth },
] as const;

/** The three views: along the bottom edge on a phone, in the header on anything wider. */
export function Tabs() {
  const view = useApp((s) => s.view);
  const t = useWords();
  return (
    <nav className="tabs" aria-label={t.views}>
      <span className="ind" aria-hidden="true" />
      {TABS.map((tab) => (
        <button key={tab.view} type="button" onClick={tab.go} aria-pressed={view === tab.view}>
          {t.tabs[tab.view]}
        </button>
      ))}
    </nav>
  );
}

/** In the place of the tabs for whoever came with a link. */
export function OwnKey() {
  const t = useWords().visit;
  return (
    <button type="button" className="ownKey" onClick={goOwn}>
      {t.own}
    </button>
  );
}

/** Why there is no dump behind the link they opened. */
export const visitWord = (words: Words, visit: NonNullable<State["visit"]>): string =>
  visit === "opening" || visit === "open" || visit === "gone" ? words.visit.gone : words.trouble[visit];
