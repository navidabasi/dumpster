import { goMonth, goWrite, tapTimeline } from "@/state/nav";
import { useApp } from "@/state/store";

const TABS = [
  { view: "write", go: goWrite },
  { view: "timeline", go: tapTimeline },
  { view: "month", go: goMonth },
] as const;

/** The three views: along the bottom edge on a phone, in the header on anything wider. */
export function Tabs() {
  const view = useApp((s) => s.view);
  return (
    <nav className="tabs" aria-label="Views">
      <span className="ind" aria-hidden="true" />
      {TABS.map((tab) => (
        <button key={tab.view} type="button" onClick={tab.go} aria-pressed={view === tab.view}>
          {tab.view}
        </button>
      ))}
    </nav>
  );
}
