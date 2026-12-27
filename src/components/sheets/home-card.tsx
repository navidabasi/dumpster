import { useEffect, useState, useSyncExternalStore } from "react";
import { install, markAsked, mayAsk, onWayChange, type Way, wayHome } from "@/lib/home";
import type { IconName } from "@/lib/icons";
import { useWords } from "@/state/lang";
import { closeSheet } from "@/state/nav";
import { setState, type State, useApp } from "@/state/store";
import { Icon } from "../icon";

/** In front of the steps. Without steps the browser has a question of its own to open. */
const ICONS: Record<Way, IconName[]> = {
  phone: [],
  computer: [],
  iphone: ["share", "add"],
  android: ["dots", "add"],
  mac: ["add"],
};

const useWay = (): Way | null => useSyncExternalStore(onWayChange, wayHome, () => null);

export function HomeCard() {
  // stays the same while the card goes down, also once the browser has asked
  const [way] = useState(wayHome);
  const t = useWords().home;
  if (!way) return null;
  const { title, about, steps } = t[way];
  return (
    <>
      <div className="homeHead">
        {/* eslint-disable-next-line @next/next/no-img-element -- the icon as it will look */}
        <img src="/icons/192.png" width={60} height={60} alt="" />
        <h2>{title}</h2>
      </div>
      <p className="riseSoft">{about}</p>
      {steps.length ? (
        <>
          <ol className="homeSteps">
            {steps.map((step, k) => (
              <li key={step}>
                <Icon name={ICONS[way][k]} size={22} />
                <span>{step}</span>
              </li>
            ))}
          </ol>
          <button type="button" className="riseGo" onClick={closeSheet}>
            {t.gotIt}
          </button>
        </>
      ) : (
        <div className="riseTwo">
          <button type="button" className="riseGo quiet" onClick={closeSheet}>
            {t.notNow}
          </button>
          <button
            type="button"
            className="riseGo"
            onClick={() => {
              install();
              closeSheet();
            }}
          >
            {way === "phone" ? t.add : t.install}
          </button>
        </div>
      )}
    </>
  );
}

/** Always in the menu, for whoever said not now. */
export function HomeRow() {
  const way = useWay();
  const t = useWords().home;
  if (!way) return null;
  return (
    <button type="button" className="riseRow" onClick={() => setState({ sheet: "home" })}>
      <Icon name="add" size={22} />
      <span>{t[way].row}</span>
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
