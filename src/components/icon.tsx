import { ICONS, type IconName } from "@/lib/icons";

/** These point somewhere, so they turn around where people read from right to left. */
const POINTS = new Set<IconName>(["left", "right", "go", "exit", "enter", "lines"]);

/**
 * Hearts fill up when their button is pressed, so those are styled by class. `line` draws a plain
 * outline instead, for menus and lists.
 */
export function Icon({ name, size, line = false }: { name: IconName; size: number; line?: boolean }) {
  if (name === "heart" && !line) {
    return (
      <svg className="hrt" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
        <path d={ICONS.heart} />
      </svg>
    );
  }
  return (
    <svg
      className={POINTS.has(name) ? "points" : undefined}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={ICONS[name]} />
    </svg>
  );
}
