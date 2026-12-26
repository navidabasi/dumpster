import { useEffect, useState, useSyncExternalStore } from "react";
import { install, markAsked, mayAsk, onWayChange, type Way, wayHome } from "@/lib/home";
import type { IconName } from "@/lib/icons";
import { closeSheet } from "@/state/nav";
import { setState, type State, useApp } from "@/state/store";
import { Icon } from "../icon";

const PHONE = { row: "add to home screen", title: "add dumpster to your home screen" };
const FULL = "it opens full screen, one tap away.";
const WINDOW = "it opens in its own window, one click away.";
const AGAIN = "you'll sign in once more there.";

/** `row` is its name in the menu. With steps the browser has no button for it, so we say where it is. */
const WAYS: Record<Way, { row: string; title: string; about: string; steps?: [IconName, string][] }> = {
  phone: { ...PHONE, about: FULL },
  computer: { row: "install the app", title: "install dumpster on your computer", about: WINDOW },
  iphone: {
    ...PHONE,
    about: `${FULL} ${AGAIN}`,
    steps: [
      ["share", "tap share. if you don't see it, tap the three dots first."],
      ["add", "scroll down and tap add to home screen."],
    ],
  },
  android: {
    ...PHONE,
    about: FULL,
    steps: [
      ["dots", "open your browser's menu."],
      ["add", "tap add to home screen."],
    ],
  },
  mac: {
    row: "add to dock",
    title: "add dumpster to your dock",
    about: `${WINDOW} ${AGAIN}`,
    steps: [["add", "in the menu bar, choose file, then add to dock."]],
  },
};

const useWay = (): Way | null => useSyncExternalStore(onWayChange, wayHome, () => null);

export function HomeCard() {
  // stays the same while the card goes down, also once the browser has asked
  const [way] = useState(wayHome);
  if (!way) return null;
  const { title, about, steps } = WAYS[way];
  return (
    <>
      <div className="homeHead">
        {/* eslint-disable-next-line @next/next/no-img-element -- the icon as it will look */}
        <img src="/icons/192.png" width={60} height={60} alt="" />
        <h2>{title}</h2>
      </div>
      <p className="riseSoft">{about}</p>
      {steps ? (
        <>
          <ol className="homeSteps">
            {steps.map(([icon, words]) => (
              <li key={icon}>
                <Icon name={icon} size={22} />
                <span>{words}</span>
              </li>
            ))}
          </ol>
          <button type="button" className="riseGo" onClick={closeSheet}>
            got it
          </button>
        </>
      ) : (
        <div className="riseTwo">
          <button type="button" className="riseGo quiet" onClick={closeSheet}>
            not now
          </button>
          <button
            type="button"
            className="riseGo"
            onClick={() => {
              install();
              closeSheet();
            }}
          >
            {way === "phone" ? "add it" : "install it"}
          </button>
        </div>
      )}
    </>
  );
}

/** Always in the menu, for whoever said not now. */
export function HomeRow() {
  const way = useWay();
  if (!way) return null;
  return (
    <button type="button" className="riseRow" onClick={() => setState({ sheet: "home" })}>
      <Icon name="add" size={22} />
      <span>{WAYS[way].row}</span>
    </button>
  );
}

/**
 * Comes up by itself once, for people who keep their dumps here: from the second dump on, so it never
 * follows right after choosing a theme. Not for visitors, whose draft would stay behind in the browser.
 */
export function useHomeCard(quiet: (s: State) => boolean): void {
  const way = useWay();
  const ready = useApp((s) => s.account !== null && !s.picking && s.dumps.length > 1 && quiet(s));
  useEffect(() => {
    if (!way || !ready || !mayAsk()) return;
    const timer = setTimeout(() => {
      // about to write, with the keyboard up
      const writing = document.activeElement?.matches("input, textarea");
      if (writing && window.matchMedia("(pointer: coarse)").matches) return;
      markAsked();
      setState({ sheet: "home" });
    }, 2500);
    return () => clearTimeout(timer);
  }, [way, ready]);
}
