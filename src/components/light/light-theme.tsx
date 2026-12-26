import { useMemo } from "react";
import type { Theme } from "@/lib/themes";
import { scrollToSection, showSift } from "@/state/nav";
import { getState, shown, useApp } from "@/state/store";
import { LightCalendar } from "./calendar";
import { LightComposer } from "./composer";
import { Entry } from "./entry";
import { Tabs } from "../tabs";
import { LightHeader } from "./header";

/** The themes that are one long page: in the light, prints, and both by day. */
export function LightTheme({ theme, away }: { theme: Theme; away: boolean }) {
  const { print, day } = theme;
  const month = useApp((s) => s.view === "month");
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
        className={`o shell${away ? " away" : ""} ${print ? "skPrint" : "skLight"}${day ? " day" : ""}${month ? " cal" : ""}`}
      >
        <LightHeader />
        <div className="thread" data-thread="1" aria-hidden="true" />
        <main className="snapScroller" data-scroll="1">
          <LightComposer print={print} />
          <Dumps print={print} />
          <section className="endSpacer" />
        </main>
        {month ? <LightCalendar print={print} /> : null}
        <Tabs />
      </div>
    </>
  );
}

function Dumps({ print }: { print: boolean }) {
  const dumps = useApp((s) => s.dumps);
  const sift = useApp((s) => s.sift);
  const loading = useApp((s) => s.account !== null && !s.loaded);
  const list = useMemo(() => shown({ dumps, sift }), [dumps, sift]);

  if (!list.length) {
    return (
      <section className="snapSection" data-secn="1">
        <button
          type="button"
          className="emptyState"
          data-card="1"
          onClick={() => (getState().sift ? showSift(null) : scrollToSection(false, 0))}
        >
          {loading ? "loading your timeline..." : emptyWords(sift)}
        </button>
      </section>
    );
  }
  return list.map((dump, k) => <Entry key={dump.id} dump={dump} k={k} print={print} />);
}

function emptyWords(sift: string | null): string {
  if (sift === "fav") return "no favorites yet. tap the heart on any dump.";
  if (sift) return "nothing in this folder yet.";
  return "your timeline is empty. first dump starts it.";
}
