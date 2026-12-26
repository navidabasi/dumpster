"use client";

import { type CSSProperties, useEffect, useLayoutEffect, useRef } from "react";
import { connection } from "@/data/config";
import { keepFullHeight } from "@/lib/full-height";
import { aimFor } from "@/lib/scenery";
import { mount } from "@/lib/stage";
import { playStartup } from "@/lib/startup-sound";
import { DEFAULT_THEME, type Theme, THEMES } from "@/lib/themes";
import { start } from "@/state/account";
import { onKey } from "@/state/keys";
import { restoreTheme } from "@/state/theme";
import { letGo, lightIsOn, onPageWheel, scrollToSection, settle } from "@/state/nav";
import { rig } from "@/state/rig";
import { getState, setState, shown, useApp } from "@/state/store";
import { Gate } from "./gate";
import { GlowTheme } from "./glow/glow-theme";
import { Sky } from "./glow/sky";
import { LightTheme } from "./light/light-theme";
import { MenuCard } from "./menu-card";
import { GlowSheet } from "./sheets/glow-sheet";
import { LightSheet } from "./sheets/light-sheet";
import { Sift } from "./sift";
import { ThemeCard } from "./theme-card";
import { Update } from "./update";
import { Viewer } from "./viewer";

const varsOf = (theme: Theme, tab: number, dir: number): CSSProperties =>
  ({
    "--ink": theme.ink,
    "--soft": theme.soft,
    "--out": theme.out,
    "--outSoft": theme.outSoft,
    "--btn": theme.btn,
    "--btnInk": theme.btnInk,
    "--br": theme.br,
    "--panel": theme.panel,
    "--pInk": theme.pInk,
    "--pSoft": theme.pSoft,
    "--navN": theme.navN,
    "--bar": theme.bar,
    "--tab": tab,
    "--indBg": theme.indBg,
    "--indR": theme.indR,
    "--tabOn": theme.tabOn,
    "--indN": theme.indN,
    "--hand": theme.hand,
    "--heart": theme.heart,
    "--dir": dir,
    "--fw": theme.fw,
    "--ls": theme.ls,
    "--lead": theme.lh,
    "--bg": theme.bg,
    "--floorT": theme.floor,
    background: theme.bg,
    fontFamily: theme.font,
  }) as CSSProperties;

const TAB = { write: 0, timeline: 1, month: 2 };

export function Dumpster() {
  const root = useRef<HTMLDivElement>(null);
  const name = useApp((s) => s.theme);
  const view = useApp((s) => s.view);
  const dir = useApp((s) => s.dir);
  const sheet = useApp((s) => s.sheet);
  const gate = useApp((s) => s.gate);
  const gone = useApp((s) => s.gone);
  const photo = useApp((s) => s.photo);
  const dump = useApp((s) => (s.photo === null ? undefined : shown(s)[Math.min(s.i, shown(s).length - 1)]));
  const theme = THEMES[name];
  const viewing = photo !== null && dump !== undefined && photo < dump.photos.length;
  const away = viewing || (gate !== null && !gone);

  useLayoutEffect(restoreTheme, []);
  useEffect(start, []);
  useEffect(() => {
    if (root.current) return run(root.current);
  }, []);

  return (
    <div ref={root} className={`dz ${theme.cls}${theme.day ? " day" : ""}`} style={varsOf(theme, TAB[view], dir)}>
      {name === "landfill" && viewing ? <Sky /> : null}
      {theme.theatre ? <LightTheme theme={theme} away={away} /> : <GlowTheme theme={theme} away={away} />}
      <Sift />
      <div className="ghosts" aria-hidden="true" />
      <div className="fx" aria-hidden="true" />
      {sheet && sheet !== "looks" ? theme.theatre ? <LightSheet sheet={sheet} /> : <GlowSheet sheet={sheet} /> : null}
      <MenuCard />
      <ThemeCard />
      {gate ? <Gate mode={gate} /> : null}
      {viewing ? <Viewer dump={dump} at={photo} theme={theme} /> : null}
      <Notice />
      {connection === "none" ? <NotConnected /> : null}
      <Settle />
    </div>
  );
}

/** Starts the motion engine and the listeners that belong to the whole page. */
function run(root: HTMLElement): () => void {
  rig.root = root;
  rig.stage = mount(root, (width) => {
    const s = getState();
    const scene = {
      theme: s.theme,
      month: s.view === "month",
      viewing: s.photo !== null,
      gate: s.gate !== null,
    };
    return aimFor(scene, width, lightIsOn);
  });
  const letShrink = keepFullHeight(root);
  const hush = getState().theme === DEFAULT_THEME ? playStartup() : undefined;
  scrollToSection(true);

  let touched = false;
  const onPointer = (event: PointerEvent) => {
    touched = true;
    if (event.pointerType === "touch") letGo();
    if (getState().pop && !(event.target as Element).closest("[data-pop]")) setState({ pop: null });
  };
  const onWheel = (event: WheelEvent) => {
    touched = true;
    onPageWheel(event);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    touched = true;
    onKey(event);
  };
  root.addEventListener("pointerdown", onPointer);
  root.addEventListener("wheel", onWheel, { passive: false });
  window.addEventListener("keydown", onKeyDown);
  void document.fonts.ready.then(() => touched || scrollToSection(true));

  return () => {
    root.removeEventListener("pointerdown", onPointer);
    root.removeEventListener("wheel", onWheel);
    window.removeEventListener("keydown", onKeyDown);
    hush?.();
    letShrink();
    rig.stage?.stop();
    rig.stage = null;
    rig.root = null;
  };
}

/** Renders nothing: lets the engine and the animations know that something on the page changed. */
function Settle() {
  const state = useApp((s) => s);
  useLayoutEffect(() => settle(state), [state]);
  return null;
}

/** One short message at the bottom. While writing in the theatre it shows under the composer instead. */
function Notice() {
  const notice = useApp((s) =>
    THEMES[s.theme].theatre && s.view === "write" && !s.gate && s.photo === null ? "" : s.notice,
  );
  return (
    <div className="toastAt" role="status">
      {notice ? <p className="toast">{notice}</p> : null}
      <Update />
    </div>
  );
}

function NotConnected() {
  return (
    <div className="unplugged" role="alertdialog" aria-modal="true" aria-label="this app isn't connected yet">
      <div>
        <p className="script">dumpster.</p>
        <h1>this app isn&apos;t connected yet</h1>
        <p>
          it was built without its Firebase keys, so there is nowhere to keep your dumps. the README in the project says
          how to add them.
        </p>
      </div>
    </div>
  );
}
