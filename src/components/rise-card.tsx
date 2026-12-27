import { type PointerEvent, type ReactNode, useLayoutEffect, useRef } from "react";
import { calm } from "@/state/rig";
import { useDialog } from "./sheets/dialog";

/** How stiff the spring is: it gets there in about 0.4 seconds, without bouncing. */
const PULL = (2 * Math.PI) / 0.4;
/** Pixels a finger moves before it counts as dragging instead of tapping. */
const DRAG = 8;

type Point = { y: number; t: number };

/** Lets the keyboard come up for the box that has the focus, see `Search` in sheets/cards.tsx. */
function callKeyboard(card: HTMLElement): void {
  const box = card.querySelector<HTMLInputElement>('input[inputmode="none"]');
  if (!box) return;
  box.removeAttribute("inputmode");
  // that is enough for an iPhone, which would ignore a focus this long after the tap. Others want the focus again
  if (document.activeElement !== box || CSS.supports("-webkit-touch-callout", "none")) return;
  box.blur();
  box.focus({ preventScroll: true });
}

/** Past its place the card follows less and less, so the edge feels soft. */
const stretch = (y: number, height: number): number => (y * height * 0.55) / (height - 0.55 * y);

/** `list` is what scrolls under the finger, if anything does. */
type Drag = { x: number; y: number; grab: number | null; trail: Point[]; list: Element | null };

/**
 * A card that rises from the bottom edge and sinks back into it. It can be dragged down to close,
 * and caught while it is still moving: the spring always starts from where the card is and how fast.
 * When what it holds changes, its top edge glides to the new height.
 */
export function RiseCard({
  holds,
  close,
  gone,
  label,
  children,
}: {
  /** What is in it; null when it is closed. */
  holds: string | null;
  close: () => void;
  /** It is out of sight. */
  gone: () => void;
  label: string;
  children: ReactNode;
}) {
  const open = holds !== null;
  const room = useRef<HTMLDivElement>(null);
  const shade = useRef<HTMLDivElement>(null);
  const card = useDialog<HTMLElement>(open, holds);
  /** How far the card is below its place, and how fast it goes, in pixels and seconds. */
  const now = useRef({ y: 0, speed: 0, frame: 0, height: 0 });
  const drag = useRef<Drag | null>(null);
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
      if (up) return callKeyboard(card.current!);
      room.current!.style.visibility = "";
      // Waits in its place, unseen. Opening moves the focus first and the card after, because an iPhone
      // scrolls the page to wherever a text box was when its keyboard came up.
      card.current!.style.transform = "";
      gone();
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
      if (up && Math.abs(left) < depth() / 10) callKeyboard(card.current!);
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
      now.current.height = card.current!.offsetHeight;
      place(depth());
    }
    spring(open);
    // the helpers only touch refs, so they never go stale
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, holds]);
  useLayoutEffect(() => {
    const at = now.current;
    const node = card.current!;
    // Without this, Chrome answers a flick with a fling of its own and swallows the next tap to stop it.
    const claim = (event: TouchEvent) => {
      if (drag.current && drag.current.grab !== null && event.cancelable) event.preventDefault();
    };
    node.addEventListener("touchmove", claim, { passive: false });
    const grown = new ResizeObserver(() => {
      const by = node.offsetHeight - at.height;
      at.height += by;
      if (!by || !room.current!.classList.contains("open")) return;
      place(at.y + by);
      if (!drag.current || drag.current.grab === null) spring(true);
    });
    grown.observe(node);
    return () => {
      grown.disconnect();
      node.removeEventListener("touchmove", claim);
      cancelAnimationFrame(at.frame);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [card]);

  function onPointerDown(event: PointerEvent): void {
    dragged.current = false;
    const on = event.target as Element;
    const near = on.closest("[data-list]");
    const list = near && near.scrollHeight > near.clientHeight ? near : null;
    // a mouse selects words in a box and pulls the bar of a list
    const own = on.closest("input") || (list && event.pointerType === "mouse");
    drag.current =
      event.isPrimary && !event.button && !own
        ? { x: event.clientX, y: event.clientY, grab: null, trail: [], list }
        : null;
  }

  function onPointerMove(event: PointerEvent<HTMLElement>): void {
    const hold = drag.current;
    if (!hold || !event.isPrimary) return;
    if (hold.grab === null) {
      const [x, y] = [Math.abs(event.clientX - hold.x), Math.abs(event.clientY - hold.y)];
      if (Math.max(x, y) < DRAG) return;
      const { list } = hold;
      const scrolls = list && (event.clientY < hold.y || list.scrollTop > 0);
      if (x > y || scrolls) {
        drag.current = null; // sideways goes through the faces, and a list scrolls until it is at its top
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

  return (
    <div ref={room} className={open ? "rise open" : "rise"} inert={!open}>
      <div ref={shade} className="riseShade" onClick={close} />
      <section
        ref={card}
        tabIndex={-1}
        className="riseIn"
        role="dialog"
        aria-modal="true"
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
        {/* the landfill's card is a layer of soil; hidden everywhere else */}
        <svg className="riseSoil" viewBox="0 0 390 22" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0 22V13C34 3 66 5 104 10s70 9 112 3 74-12 110-7 48 8 64 4v12z" />
        </svg>
        <span className="riseGrip" aria-hidden="true" />
        {children}
      </section>
    </div>
  );
}
