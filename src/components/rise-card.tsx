import { type PointerEvent, type ReactNode, useLayoutEffect, useRef } from "react";
import { calm } from "@/state/rig";
import { useDialog } from "./sheets/dialog";

/** How stiff the spring is: it gets there in about 0.4 seconds, without bouncing. */
const PULL = (2 * Math.PI) / 0.4;
/** Pixels a finger moves before it counts as dragging instead of tapping. */
const DRAG = 8;

type Point = { y: number; t: number };

/** Past its place the card follows less and less, so the edge feels soft. */
const stretch = (y: number, height: number): number => (y * height * 0.55) / (height - 0.55 * y);

/**
 * A card that rises from the bottom edge and sinks back into it. It can be dragged down to close,
 * and caught while it is still moving: the spring always starts from where the card is and how fast.
 */
export function RiseCard({
  open,
  close,
  label,
  menu = false,
  children,
}: {
  open: boolean;
  close: () => void;
  label: string;
  /** The app's menu; anything else is a dialog. */
  menu?: boolean;
  children: ReactNode;
}) {
  const room = useRef<HTMLDivElement>(null);
  const shade = useRef<HTMLDivElement>(null);
  const card = useDialog<HTMLElement>(open);
  /** How far the card is below its place, and how fast it goes, in pixels and seconds. */
  const now = useRef({ y: 0, speed: 0, frame: 0 });
  const drag = useRef<{ x: number; y: number; grab: number | null; trail: Point[] } | null>(null);
  const dragged = useRef(false);

  /** From its place to out of sight, shadow included. */
  const depth = (): number => room.current!.offsetHeight - card.current!.offsetTop + 60;

  function place(y: number): void {
    now.current.y = y;
    card.current!.style.setProperty("transform", `translateY(${y}px)`);
    shade.current!.style.opacity = String(Math.min(1, Math.max(0, 1 - y / depth())));
  }

  function spring(up: boolean): void {
    const at = now.current;
    const goal = up ? 0 : depth();
    cancelAnimationFrame(at.frame);
    const rest = () => {
      at.speed = 0;
      place(goal);
      if (!up) room.current!.style.visibility = "";
    };
    if (calm()) return rest();
    let before: number | null = null;
    const step = (time: number) => {
      const t = Math.min(0.064, (time - (before ?? time)) / 1000);
      before = time;
      // a critically damped spring, solved exactly, so slow frames can't make it shake
      const far = at.y - goal;
      const push = at.speed + PULL * far;
      const left = (far + push * t) * Math.exp(-PULL * t);
      at.speed = push * Math.exp(-PULL * t) - PULL * left;
      if (Math.abs(left) < 0.5 && Math.abs(at.speed) < 20) return rest();
      place(goal + left);
      at.frame = requestAnimationFrame(step);
    };
    at.frame = requestAnimationFrame(step);
  }

  useLayoutEffect(() => {
    const { style } = room.current!;
    const hidden = style.visibility !== "visible";
    if (!open && hidden) return;
    if (hidden) {
      style.visibility = "visible";
      place(depth());
    }
    spring(open);
    // the helpers only touch refs, so they never go stale
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  useLayoutEffect(() => {
    const at = now.current;
    const node = card.current!;
    // Without this, Chrome answers a flick with a fling of its own and swallows the next tap to stop it.
    const claim = (event: TouchEvent) => {
      if (drag.current && drag.current.grab !== null && event.cancelable) event.preventDefault();
    };
    node.addEventListener("touchmove", claim, { passive: false });
    return () => {
      node.removeEventListener("touchmove", claim);
      cancelAnimationFrame(at.frame);
    };
  }, [card]);

  function onPointerDown(event: PointerEvent): void {
    dragged.current = false;
    drag.current =
      event.isPrimary && !event.button ? { x: event.clientX, y: event.clientY, grab: null, trail: [] } : null;
  }

  function onPointerMove(event: PointerEvent<HTMLElement>): void {
    const hold = drag.current;
    if (!hold || !event.isPrimary) return;
    if (hold.grab === null) {
      const [x, y] = [Math.abs(event.clientX - hold.x), Math.abs(event.clientY - hold.y)];
      if (Math.max(x, y) < DRAG) return;
      if (x > y) {
        drag.current = null; // sideways scrolls the row of pictures
        return;
      }
      cancelAnimationFrame(now.current.frame);
      hold.grab = event.clientY - now.current.y;
      dragged.current = true;
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    hold.trail.push({ y: event.clientY, t: event.timeStamp });
    const y = event.clientY - hold.grab;
    place(y > 0 ? y : stretch(y, event.currentTarget.offsetHeight));
  }

  function onPointerUp(event: PointerEvent<HTMLElement>): void {
    const hold = drag.current;
    drag.current = null;
    if (!hold || hold.grab === null) return;
    const at = now.current;
    const trail = hold.trail.filter((point) => event.timeStamp - point.t < 100);
    const [first, last] = [trail[0], trail[trail.length - 1]];
    at.speed = first && last.t > first.t ? ((last.y - first.y) / (last.t - first.t)) * 1000 : 0;
    // what decides is where a flick would come to rest, not where the finger let go
    const down = event.type === "pointerup" && at.y + at.speed / 2 > event.currentTarget.offsetHeight / 2;
    if (down) close();
    else spring(true);
  }

  const Card = menu ? "nav" : "section";
  return (
    <div ref={room} className={`rise${menu ? " riseMenu" : ""}${open ? " open" : ""}`} inert={!open} data-pop="1">
      <div ref={shade} className="riseShade" onClick={close} />
      <Card
        ref={card}
        tabIndex={-1}
        className="riseIn"
        role={menu ? undefined : "dialog"}
        aria-modal={menu ? undefined : true}
        aria-label={label}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onClickCapture={(event) => {
          // letting go after a drag is not a tap on whatever is under the finger
          if (dragged.current) event.stopPropagation();
          dragged.current = false;
        }}
      >
        <span className="riseGrip" aria-hidden="true" />
        {children}
      </Card>
    </div>
  );
}
