import { useMemo } from "react";
import { openGate } from "@/state/account";
import { useWords } from "@/state/lang";
import { goWrite, openSearch } from "@/state/nav";
import { goOwn } from "@/state/sharing";
import { setState, shown, useApp } from "@/state/store";
import type { Theme } from "@/lib/themes";
import { Icon } from "../icon";
import { Face } from "../photos";
import { OwnKey, Tabs, visitWord } from "../tabs";
import { GlowEntry } from "./entry";
import { Edge, Layer, LayerNote, ROCK } from "./layers";
import { GlowMonth } from "./month";
import { Cord, GlowWrite } from "./write";

/** Spotlight, lights on, wax and landfill share one layout; in the landfill every dump is a layer of soil. */
export function GlowTheme({ theme, away }: { theme: Theme; away: boolean }) {
  const month = useApp((s) => s.view === "month");
  const visitor = useApp((s) => s.visit !== null);
  const guest = useApp((s) => s.ready && !s.account);
  const covered = useApp((s) => s.view === "month" || s.photo !== null || s.gate !== null);
  const land = useApp((s) => s.theme === "landfill");
  const wax = covered ? undefined : theme.wax;
  return (
    <div
      className={`shell glowShell${away ? " away" : ""}${month ? " cal" : ""}${guest ? " guest" : ""}${visitor ? " visitor" : ""}`}
    >
      <GlowHeader theme={theme} />
      <main className="glowPage" data-scroll="1">
        <div className="pageIn">
          {/* the engine puts its canvas in here */}
          <div className="wall" data-wall="1" aria-hidden="true" style={{ opacity: theme.lamp }} />
          {visitor ? null : <GlowWrite theme={theme} wax={wax} land={land} />}
          <Dumps theme={theme} wax={wax} land={land} />
          <section className="endSpacer" style={land ? { background: ROCK } : undefined}>
            {land ? <Edge seed={5} fill={ROCK} /> : null}
          </section>
        </div>
      </main>
      {month ? <GlowMonth theme={theme} /> : null}
      {visitor ? <OwnKey /> : <Tabs />}
    </div>
  );
}

function Dumps({ theme, wax, land }: { theme: Theme; wax?: string; land: boolean }) {
  const dumps = useApp((s) => s.dumps);
  const theirs = useApp((s) => s.theirs);
  const sift = useApp((s) => s.sift);
  const visit = useApp((s) => s.visit);
  const loading = useApp((s) => (s.account !== null && !s.loaded) || s.visit === "opening");
  const fresh = useApp((s) => s.fresh);
  const list = useMemo(() => shown({ dumps, theirs, sift }), [dumps, theirs, sift]);

  const all = useWords();
  const t = all.timeline;

  if (!list.length) {
    const words = loading
      ? t.loading
      : visit
        ? visitWord(all, visit)
        : sift === "fav"
          ? t.noFavorites
          : sift
            ? t.emptyFolder
            : t.nothing;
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

function GlowHeader({ theme }: { theme: Theme }) {
  const visitor = useApp((s) => s.visit !== null);
  const ready = useApp((s) => s.ready);
  const signed = useApp((s) => s.account !== null);
  const menu = useApp((s) => s.sheet === "menu" || s.sheet === "hint");
  const { header: t, gate } = useWords();
  if (visitor)
    return (
      <header className="top">
        <div />
        <button type="button" onClick={goOwn} dir="ltr" className="script logo small">
          dumpster.
        </button>
        <div />
      </header>
    );
  return (
    <header className="top">
      <div>
        {signed ? (
          <button
            type="button"
            className="face"
            onClick={() => setState({ sheet: "profile" })}
            aria-label={t.profile}
            title={t.profile}
          >
            <Face />
          </button>
        ) : null}
        {ready && !signed ? (
          <button type="button" className="signUpB" onClick={openGate}>
            {gate.signUp}
          </button>
        ) : null}
      </div>
      <button type="button" onClick={goWrite} dir="ltr" aria-label={t.toWriting} className="script logo small">
        dumpster.
      </button>
      <div>
        <button type="button" className="topKey" onClick={openSearch} aria-label={t.search} title={t.searchKeys}>
          <Icon name="search" size={20} />
        </button>
        <button
          type="button"
          className="topKey wide"
          onClick={() => setState({ sheet: "looks" })}
          aria-label={t.theme}
          title={t.theme}
        >
          <span className="themeDot" style={{ background: theme.dot }} />
        </button>
        <button
          type="button"
          className="topKey"
          onClick={() => setState({ sheet: "menu" })}
          aria-expanded={menu}
          aria-label={t.menu}
        >
          <Icon name="burger" size={24} />
        </button>
      </div>
    </header>
  );
}
