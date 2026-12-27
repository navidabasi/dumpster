import { useMemo } from "react";
import type { Theme } from "@/lib/themes";
import { useWords } from "@/state/lang";
import { scrollToSection, showSift } from "@/state/nav";
import { goOwn } from "@/state/sharing";
import { getState, shown, useApp } from "@/state/store";
import { LightCalendar } from "./calendar";
import { LightComposer } from "./composer";
import { Entry } from "./entry";
import { OwnKey, Tabs, visitWord } from "../tabs";
import { LightHeader } from "./header";

/** The themes that are one long page: in the light, prints, and both by day. */
export function LightTheme({ theme, away }: { theme: Theme; away: boolean }) {
  const { print, day } = theme;
  const month = useApp((s) => s.view === "month");
  const visitor = useApp((s) => s.visit !== null);
  return (
    <>
      <div className={day ? "o day" : "o"} aria-hidden="true">
        <div className="lavaBackdrop" />
        <div className="texture" />
        <div className="theaterMask" data-mask="1">
          <div className="dayRoom" />
          <div className="flush" />
        </div>
        <div className="grain" />
      </div>
      <div
        className={`o shell${away ? " away" : ""} ${print ? "skPrint" : "skLight"}${day ? " day" : ""}${month ? " cal" : ""}${visitor ? " visitor" : ""}`}
      >
        <LightHeader />
        <div className="thread" data-thread="1" aria-hidden="true" />
        <main className="snapScroller" data-scroll="1">
          {visitor ? null : <LightComposer print={print} />}
          <Dumps print={print} />
          <section className="endSpacer" />
        </main>
        {month ? <LightCalendar print={print} /> : null}
        {visitor ? <OwnKey /> : <Tabs />}
      </div>
    </>
  );
}

function Dumps({ print }: { print: boolean }) {
  const dumps = useApp((s) => s.dumps);
  const theirs = useApp((s) => s.theirs);
  const sift = useApp((s) => s.sift);
  const visit = useApp((s) => s.visit);
  const loading = useApp((s) => (s.account !== null && !s.loaded) || s.visit === "opening");
  const list = useMemo(() => shown({ dumps, theirs, sift }), [dumps, theirs, sift]);

  const words = useWords();
  const t = words.timeline;

  if (!list.length) {
    return (
      <section className="snapSection" data-secn="1">
        <button
          type="button"
          className="emptyState"
          data-card="1"
          onClick={() => (visit ? goOwn() : getState().sift ? showSift(null) : scrollToSection(false, 0))}
        >
          {loading
            ? t.loading
            : visit
              ? visitWord(words, visit)
              : sift === "fav"
                ? t.noFavorites
                : sift
                  ? t.emptyFolder
                  : t.empty}
        </button>
      </section>
    );
  }
  return list.map((dump, k) => <Entry key={dump.id} dump={dump} k={k} print={print} />);
}
