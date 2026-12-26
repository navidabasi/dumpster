import { useMemo } from "react";
import { openGate } from "@/state/account";
import { go, goMonth, goWrite } from "@/state/nav";
import { setState, shown, useApp } from "@/state/store";
import type { Theme } from "@/lib/themes";
import { Icon } from "../icon";
import { Face } from "../photos";
import { Layers } from "./layers";
import { GlowMonth } from "./month";
import { GlowTimeline } from "./timeline";
import { GlowWrite } from "./write";

/** Spotlight, lights on, wax and landfill share one layout; the landfill digs instead of floating. */
export function GlowTheme({ theme, away }: { theme: Theme; away: boolean }) {
  const view = useApp((s) => s.view);
  const land = useApp((s) => s.theme === "landfill");
  const dumps = useApp((s) => s.dumps);
  const sift = useApp((s) => s.sift);
  const filtered = useMemo(() => shown({ dumps, sift, view: "timeline", theme: "wax" }), [dumps, sift]);
  const list = view === "timeline" ? filtered : dumps;
  return (
    <div className={away ? "shell glowShell away" : "shell glowShell"}>
      <GlowHeader theme={theme} />
      {view === "write" ? <GlowWrite theme={theme} land={land} /> : null}
      {view === "timeline" && !land ? <GlowTimeline theme={theme} list={list} /> : null}
      {land && view !== "month" ? <Layers theme={theme} list={list} dig={view === "timeline"} /> : null}
      {view === "month" ? <GlowMonth theme={theme} /> : null}
    </div>
  );
}

const TABS = [
  { view: "write", go: goWrite },
  // keeps the filter; the menu's "timeline" is the way back to everything
  { view: "timeline", go: () => go({ view: "timeline", pop: null, selecting: false, chosen: {} }) },
  { view: "month", go: goMonth },
] as const;

function GlowHeader({ theme }: { theme: Theme }) {
  const view = useApp((s) => s.view);
  const ready = useApp((s) => s.ready);
  const signed = useApp((s) => s.account !== null);
  const menu = useApp((s) => s.pop === "menu" || s.pop === "hint");
  return (
    <header className="top">
      <div className="topLeft">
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
        <nav className="tabs" aria-label="Views">
          <span className="ind" aria-hidden="true" data-body={theme.tabWax} data-key="tab" data-amp="0.15" />
          {TABS.map((tab) => (
            <button
              key={tab.view}
              type="button"
              onClick={tab.go}
              aria-pressed={view === tab.view}
              style={{ color: view === tab.view ? theme.tabOn : "inherit" }}
            >
              {tab.view}
            </button>
          ))}
        </nav>
      </div>
      <button
        type="button"
        onClick={goWrite}
        aria-label="dumpster, write something"
        className={view === "write" ? "script logo big" : "script logo small"}
      >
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
