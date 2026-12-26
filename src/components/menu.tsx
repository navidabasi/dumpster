import type { IconName } from "@/lib/icons";
import { askSignOut, openGate } from "@/state/account";
import { goMonth, goTimeline, goWrite, showSift } from "@/state/nav";
import { setState, useApp } from "@/state/store";
import { Key } from "./buttons";

type MenuRow = {
  name: string;
  icon: IconName;
  go: () => void;
  on?: boolean;
  note?: string | number;
  /** Stands apart from the rest. */
  far?: boolean;
};

const HINT = "your theme lives up here. change it any time.";

const openThemes = () => setState({ pop: null, sheet: "looks" });

/** The way to the themes. Lit when the menu opened to point it out. */
export function ThemeKey({ size }: { size?: number }) {
  const hint = useApp((s) => s.pop === "hint");
  return (
    <Key
      label="Change the theme"
      icon="theme"
      size={size}
      className={hint ? "lit" : ""}
      aria-description={hint ? HINT : undefined}
      autoFocus={hint}
      data-first={hint || undefined}
      onClick={openThemes}
    />
  );
}

export function ThemeHint() {
  return useApp((s) => s.pop === "hint") ? <p className="themeHint">{HINT}</p> : null;
}

/** What is in the menu, for the dropdown and the slide menu alike. */
export function useMenu(): { open: boolean; rows: MenuRow[]; toggle: () => void } {
  const open = useApp((s) => s.pop === "menu" || s.pop === "hint");
  const view = useApp((s) => s.view);
  const sift = useApp((s) => s.sift);
  const signed = useApp((s) => s.account !== null);
  const favorites = useApp((s) => s.dumps.reduce((count, dump) => count + (dump.fav ? 1 : 0), 0));
  const folders = useApp((s) => s.folders.length);

  const rows: MenuRow[] = [
    { name: "write", icon: "pen", on: view === "write", go: goWrite },
    { name: "timeline", icon: "lines", on: view === "timeline" && !sift, go: goTimeline },
    { name: "calendar", icon: "cal", on: view === "month", go: goMonth },
    {
      name: "favorites",
      icon: "heart",
      on: view === "timeline" && sift === "fav",
      note: favorites || "",
      go: () => (view === "timeline" && sift === "fav" ? setState({ pop: null }) : showSift("fav")),
    },
    {
      name: "folders",
      icon: "folder",
      note: folders || "",
      go: () => setState({ pop: null, sheet: "folder", filing: null }),
    },
  ];
  if (signed) {
    rows.push(
      { name: "profile", icon: "user", go: () => setState({ pop: null, sheet: "profile" }) },
      { name: "sign out", icon: "exit", far: true, go: askSignOut },
    );
  } else {
    rows.push({ name: "sign up", icon: "enter", far: true, go: openGate });
  }

  return { open, rows, toggle: () => setState({ pop: open ? null : "menu" }) };
}
