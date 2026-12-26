import { useEffect, useRef } from "react";
import { THEME_PICTURES } from "@/lib/themes";
import { closeSheet } from "@/state/nav";
import { setState, useApp } from "@/state/store";
import { pickTheme } from "@/state/theme";
import { Key } from "./buttons";
import { RiseCard } from "./rise-card";
import { ThemePicture } from "./sheets/theme-picture";

/** The themes, in a card at the bottom so the page above shows each one as you pick it. */
export function ThemeCard() {
  const open = useApp((s) => s.sheet === "looks");
  const theme = useApp((s) => s.theme);
  const picking = useApp((s) => s.picking);
  const row = useRef<HTMLDivElement>(null);
  useFirstChoice();

  // on a phone the row is wider than the screen; start at the one that is on
  useEffect(() => {
    const on = row.current?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (open && row.current && on) row.current.scrollLeft = on.offsetLeft - (row.current.clientWidth - on.offsetWidth) / 2;
  }, [open]);

  return (
    <RiseCard open={open} close={closeSheet} label="pick a theme">
      <div className="themeHead">
        <h2>pick a theme</h2>
        {picking ? (
          <button type="button" className="keepTheme" onClick={closeSheet}>
            keep this one
          </button>
        ) : (
          <Key label="Close" icon="x" size={22} onClick={closeSheet} />
        )}
      </div>
      <div ref={row} className="themeRow">
        {THEME_PICTURES.map((picture) => (
          <button
            key={picture.name}
            type="button"
            className="themePick"
            onClick={() => pickTheme(picture.name)}
            aria-pressed={theme === picture.name}
          >
            <ThemePicture picture={picture} radius="12px" />
            {picture.name}
          </button>
        ))}
      </div>
    </RiseCard>
  );
}

/** New people get to choose once their first dump is safe and they aren't in the middle of anything. */
function useFirstChoice(): void {
  const ready = useApp(
    (s) =>
      s.picking &&
      s.dumps.length > 0 &&
      s.phase === "idle" &&
      !(s.gate || s.sheet || s.pop || s.edit || s.text || s.draft.length) &&
      s.photo === null,
  );
  useEffect(() => {
    if (!ready) return;
    const timer = setTimeout(() => setState({ sheet: "looks" }), 600);
    return () => clearTimeout(timer);
  }, [ready]);
}
