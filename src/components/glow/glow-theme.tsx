import { useMemo } from "react";
import { openGate } from "@/state/account";
import { goWrite } from "@/state/nav";
import { setState, shown, useApp } from "@/state/store";
import type { Theme } from "@/lib/themes";
import { Icon } from "../icon";
import { Face } from "../photos";
import { Tabs } from "../tabs";
import { GlowEntry } from "./entry";
import { Edge, Layer, LayerNote, ROCK } from "./layers";
import { GlowMonth } from "./month";
import { Cord, GlowWrite } from "./write";

/** Spotlight, lights on, wax and landfill share one layout; in the landfill every dump is a layer of soil. */
export function GlowTheme({ theme, away }: { theme: Theme; away: boolean }) {
  const month = useApp((s) => s.view === "month");
  const covered = useApp((s) => s.view === "month" || s.photo !== null || s.gate !== null);
  const land = useApp((s) => s.theme === "landfill");
  const wax = covered ? undefined : theme.wax;
  return (
    <div className={`shell glowShell${away ? " away" : ""}${month ? " cal" : ""}`}>
      <GlowHeader theme={theme} />
      <main className="glowPage" data-scroll="1">
        <div className="pageIn">
          {/* the engine puts its canvas in here */}
          <div className="wall" data-wall="1" aria-hidden="true" style={{ opacity: theme.lamp }} />
          <GlowWrite theme={theme} wax={wax} land={land} />
          <Dumps theme={theme} wax={wax} land={land} />
          <section className="endSpacer" style={land ? { background: ROCK } : undefined}>
            {land ? <Edge seed={5} fill={ROCK} /> : null}
          </section>
        </div>
      </main>
      {month ? <GlowMonth theme={theme} /> : null}
      <Tabs />
    </div>
  );
}

function Dumps({ theme, wax, land }: { theme: Theme; wax?: string; land: boolean }) {
  const dumps = useApp((s) => s.dumps);
  const sift = useApp((s) => s.sift);
  const loading = useApp((s) => s.account !== null && !s.loaded);
  const fresh = useApp((s) => s.fresh);
  const list = useMemo(() => shown({ dumps, sift }), [dumps, sift]);

  if (!list.length) {
    const words = emptyLine(sift, loading);
    if (land) return <LayerNote words={words} />;
    return (
      <section className="gsec" data-secn="1">
        <Cord theme={theme} wax={wax} id="none" />
        <div className="blob note hold" data-card="1" data-lift="1" data-body={wax} data-key="none">
          <p className="words curBody">{words}</p>
        </div>
      </section>
    );
  }
  return list.map((dump, k) =>
    land ? (
      <Layer key={dump.id} dump={dump} k={k} seed={list.length - k} theme={theme} fresh={dump.id === fresh} />
    ) : (
      <GlowEntry key={dump.id} dump={dump} k={k} theme={theme} wax={wax} />
    ),
  );
}

function emptyLine(sift: string | null, loading: boolean): string {
  if (loading) return "loading your timeline...";
  if (sift === "fav") return "no favorites yet. tap the heart on any dump.";
  return sift ? "nothing in this folder yet." : "nothing here yet. write your first dump.";
}

function GlowHeader({ theme }: { theme: Theme }) {
  const ready = useApp((s) => s.ready);
  const signed = useApp((s) => s.account !== null);
  const menu = useApp((s) => s.pop === "menu" || s.pop === "hint");
  return (
    <header className="top">
      <div>
        {signed ? (
          <button
            type="button"
            className="face"
            onClick={() => setState({ sheet: "profile" })}
            aria-label="Your profile"
            title="Your profile"
          >
            <Face />
          </button>
        ) : null}
        {ready && !signed ? (
          <button type="button" className="signUpB" onClick={openGate}>
            sign up
          </button>
        ) : null}
      </div>
      <button type="button" onClick={goWrite} aria-label="dumpster, write something" className="script logo small">
        dumpster.
      </button>
      <div>
        <button
          type="button"
          className="topKey"
          onClick={() => setState({ sheet: "search" })}
          aria-label="Search your dumps"
          title="Search (Cmd/Ctrl + K)"
        >
          <Icon name="search" size={20} />
        </button>
        <button
          type="button"
          className="topKey wide"
          onClick={() => setState({ sheet: "looks" })}
          aria-label="Change the theme"
          title="Change the theme"
        >
          <span className="themeDot" style={{ background: theme.dot }} />
        </button>
        <button
          type="button"
          className="topKey"
          data-pop="1"
          onClick={() => setState({ pop: menu ? null : "menu" })}
          aria-expanded={menu}
          aria-label="Menu"
        >
          <Icon name="burger" size={24} />
        </button>
      </div>
    </header>
  );
}
