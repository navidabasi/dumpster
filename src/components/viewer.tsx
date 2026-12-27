import { type CSSProperties, type MouseEvent, type PointerEvent, useEffect, useRef } from "react";
import { type Dump, extensionFor } from "@/data/types";
import { cut, dirOf } from "@/lib/text";
import type { Theme } from "@/lib/themes";
import { askDeletePhoto, like } from "@/state/dumps";
import { useWords } from "@/state/lang";
import { closePhoto, stepPhoto } from "@/state/nav";
import { usePhotoUrl } from "@/state/photos";
import { way } from "@/state/rig";
import { getState, setState, useApp } from "@/state/store";
import { Icon } from "./icon";
import { nearest, Pic } from "./photos";

/** The photos of one dump, big, over whatever theme is on. */
export function Viewer({ dump, at, theme }: { dump: Dump; at: number; theme: Theme }) {
  const land = useApp((s) => s.theme === "landfill");
  const zoomed = useApp((s) => s.zoomed);
  const leaving = useApp((s) => s.leaving);
  const from = useApp((s) => s.from);
  const { photos } = dump;
  const photo = photos[at];
  const url = usePhotoUrl(photo.path);
  const { strip, wasDrag, enlarge, handlers } = useDrag(photos.length);
  const words = useWords();
  const t = words.photo;
  const day = words.dates.short(dump.date);
  const heart = dump.fav ? words.dump.unlike : words.dump.like;

  return (
    <>
      <div className="vwash" aria-hidden="true" style={{ background: theme.wash }} />
      {land ? (
        <section className="vsoil" aria-hidden="true">
          <svg className="edge" preserveAspectRatio="none">
            <path data-edge="3" fill="#a5475a" />
          </svg>
        </section>
      ) : null}
      <div
        className={`vstage${leaving ? " out" : ""}${zoomed ? " zoomed" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-label={t.all}
        {...handlers}
      >
        <span className="vbody" data-anchor="2" aria-hidden="true" data-body={theme.wax} data-key="main" data-main="" />
        <div className="vstrip" ref={strip}>
          {photos.map((each, k) => {
            const o = k - at;
            const main = o === 0;
            const style = {
              "--o": o,
              "--ox": from?.x ?? "0px",
              "--oy": from?.y ?? "40px",
              "--os": from?.scale ?? 0.9,
              zIndex: 9 - Math.abs(o),
              filter: main ? "none" : "brightness(.62)",
              transform: `translate(calc(-50% + var(--o) * var(--way) * var(--vstep)), calc(-50% + ${Math.abs(o) * 22}px)) rotate(calc(${Math.sign(o) * 6}deg * var(--way))) scale(${main ? 1 : 0.62})`,
            } as CSSProperties;
            return (
              <button
                key={each.path}
                type="button"
                className={main ? `vp main${from ? " fly" : ""}` : "vp"}
                aria-label={main ? (zoomed ? t.zoomOut : t.zoomIn) : t.show(k + 1)}
                style={style}
                onClick={(event) => {
                  if (wasDrag()) return;
                  if (main) enlarge(event);
                  else stepPhoto(o);
                }}
              >
                <span className="vcard" data-tilt={main ? "1" : undefined} data-zoom={main && zoomed ? "1" : "0"}>
                  <Pic path={each.path} alt={t.ofDay(k + 1, photos.length, day)} />
                  <span className="script vcap">{day}</span>
                  <span className="vshine" aria-hidden="true" />
                </span>
              </button>
            );
          })}
        </div>
      </div>
      {dump.by ? null : (
        <button
          type="button"
          className="vb vbin"
          onClick={() => askDeletePhoto(dump, photo)}
          aria-label={t.delete}
          title={t.delete}
        >
          <Icon name="trash" size={20} />
        </button>
      )}
      <button type="button" className="vb vclose" onClick={closePhoto} aria-label={t.close} title={t.close}>
        <Icon name="x" size={20} />
      </button>
      <div className="vdock">
        <button type="button" className="vwords words" onClick={closePhoto}>
          <span dir={dirOf(dump.body)}>{cut(dump.body, 84)}</span>
        </button>
        <div
          className="vthumbs"
          // slide along the small ones, and the big one keeps up
          onPointerMove={(event) => {
            if (!event.buttons) return;
            const k = nearest(event.currentTarget.querySelectorAll<HTMLElement>(".vth"), event.clientX);
            if (k !== null && k !== at) setState({ photo: k, zoomed: false, from: null });
          }}
        >
          {photos.length > 1 ? (
            <>
              <button
                type="button"
                className="vb"
                onClick={() => stepPhoto(-1)}
                aria-label={t.previous}
                style={{ opacity: at === 0 ? 0.3 : 1 }}
              >
                <Icon name="left" size={20} />
              </button>
              {photos.map((each, k) => {
                const on = k === at;
                const ring = on ? `0 0 0 3px ${theme.theatre ? "#fefef2" : "#8ceacb"}` : "0 5px 12px rgba(10,4,10,.4)";
                return (
                  <button
                    key={each.path}
                    type="button"
                    className="vth"
                    onClick={() => setState({ photo: k, zoomed: false, from: null })}
                    aria-label={t.one(k + 1)}
                    aria-pressed={on}
                    style={{ translate: `0 ${on ? "-9px" : "0"}`, boxShadow: ring }}
                  >
                    <Pic path={each.path} alt="" />
                  </button>
                );
              })}
              <button
                type="button"
                className="vb"
                onClick={() => stepPhoto(1)}
                aria-label={t.next}
                style={{ opacity: at === photos.length - 1 ? 0.3 : 1 }}
              >
                <Icon name="right" size={20} />
              </button>
            </>
          ) : null}
        </div>
        <div className="vacts">
          {dump.by ? null : (
            <button
              type="button"
              className="vb vlike"
              onClick={(event) => like(dump.id, event.currentTarget)}
              aria-pressed={dump.fav}
              aria-label={heart}
              title={heart}
            >
              <Icon name="heart" size={22} />
            </button>
          )}
          <a
            className="vb"
            href={url}
            download={`dump-${dump.date}-${at + 1}.${extensionFor(photo.type)}`}
            aria-label={t.save}
            title={t.save}
          >
            <Icon name="down" size={20} />
          </a>
        </div>
        <span aria-live="polite" className="vsr">
          {t.count(at + 1, photos.length)}
        </span>
      </div>
    </>
  );
}

type Point = { x: number; y: number };
/** How large the photo is, and how far from its place. */
type Spot = Point & { z: number };
/** Where stage.js should bring the photo, at once while someone holds it, and where it is right now. */
type Card = HTMLElement & { aim?: (Spot & { held: boolean }) | null; now?: { z: number; px: number; py: number } };

const LARGEST = 5;
const within = (value: number, most: number) => Math.min(most, Math.max(-most, value));
const between = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
/** Past the end it follows less and less, instead of stopping dead. */
const soft = (value: number, most: number) => {
  const over = Math.abs(value) - most;
  return over <= 0 ? value : Math.sign(value) * (most + (over * 120) / (over + 220));
};
/** stage.js covers this much of what is left each second, so a photo let go at some speed goes on at that speed. */
const GLIDE = 8;

/**
 * Swipe sideways for the next photo, down to put them away. Two fingers, the wheel or a tap enlarge it, as much
 * as they like, and then one finger or the mouse moves it around.
 */
function useDrag(total: number) {
  const strip = useRef<HTMLDivElement>(null);
  const swipe = useRef<(Point & { dx: number; dy: number }) | null>(null);
  const dragged = useRef(false);
  const zoomed = useApp((s) => s.zoomed);
  /** Every finger on the photo, and where all of it was when the last one came or went. */
  const down = useRef(new Map<number, Point>());
  const grip = useRef<{ at: Point; apart: number; from: Spot } | null>(null);
  const pace = useRef({ x: 0, y: 0, at: { x: 0, y: 0 }, time: 0 });

  const card = () => strip.current?.querySelector<Card>(".vp.main .vcard") ?? null;
  const spot = (main: Card | null): Spot => {
    const { z, px, py } = main?.now ?? { z: 1, px: 0, py: 0 };
    return { z, x: px, y: py };
  };

  // zooming in while a finger is down must not leave the strip pushed aside
  useEffect(() => {
    if (strip.current) strip.current.style.transform = "";
    const main = card();
    if (!zoomed && main) main.aim = null;
  }, [zoomed]);

  /** Keeps what was at `at` under `to`, however large the photo gets. */
  function place(main: Card, { at, from }: { at: Point; from: Spot }, to: Point, z: number, held: boolean): void {
    const box = main.parentElement!.getBoundingClientRect();
    const [cx, cy] = [box.left + box.width / 2, box.top + box.height / 2];
    const keep = held ? soft : within;
    const grown = z / from.z;
    main.aim = {
      z,
      x: keep(to.x - cx - (at.x - cx - from.x) * grown, (box.width / 2) * Math.max(0, z - 1)),
      y: keep(to.y - cy - (at.y - cy - from.y) * grown, (box.height / 2) * Math.max(0, z - 1)),
      held,
    };
  }

  /** Lets go of a photo of this size: it glides on, and comes back if it was pulled too far. */
  function release(main: Card): void {
    const { aim } = main;
    if (!aim) return;
    if (aim.z < 1.08) return setState({ zoomed: false });
    const box = main.parentElement!.getBoundingClientRect();
    const z = Math.min(LARGEST, aim.z);
    const late = performance.now() - pace.current.time > 80;
    const [vx, vy] = late ? [0, 0] : [pace.current.x, pace.current.y];
    main.aim = {
      z,
      x: within((aim.x * z) / aim.z + vx / GLIDE, (box.width / 2) * (z - 1)),
      y: within((aim.y * z) / aim.z + vy / GLIDE, (box.height / 2) * (z - 1)),
      held: false,
    };
  }

  // React listens to the wheel in a way that can't keep the browser from enlarging the page
  useEffect(() => {
    const stage = strip.current?.parentElement;
    if (!stage) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const main = card();
      if (!main) return;
      const at = { x: event.clientX, y: event.clientY };
      const { z: was, ...rest } = main.aim ?? { z: 1, x: 0, y: 0 };
      // two fingers on a trackpad arrive as a wheel with Ctrl, in much smaller steps
      const z = Math.min(LARGEST, Math.max(1, was * Math.exp(-event.deltaY * (event.ctrlKey ? 0.012 : 0.0022))));
      if (z < 1.02) return setState({ zoomed: false });
      place(main, { at, from: { z: was, ...rest } }, at, z, false);
      if (!getState().zoomed) setState({ zoomed: true });
    };
    stage.addEventListener("wheel", onWheel, { passive: false });
    return () => stage.removeEventListener("wheel", onWheel);
  }, []);

  function regrip(): void {
    const [a, b] = [...down.current.values()];
    const from = spot(card());
    if (!a) grip.current = null;
    else if (b) grip.current = { at: between(a, b), apart: Math.hypot(a.x - b.x, a.y - b.y) || 1, from };
    else grip.current = { at: a, apart: 0, from };
    pace.current = { x: 0, y: 0, at: a ?? { x: 0, y: 0 }, time: performance.now() };
  }

  /** How fast the one finger goes, in pixels a second, over its last few moves. */
  function clock(to: Point): void {
    const { x, y, at, time } = pace.current;
    const now = performance.now();
    const passed = Math.max(1, now - time) / 1000;
    const blend = (had: number, way: number) => had * 0.4 + (way / passed) * 0.6;
    pace.current = { x: blend(x, to.x - at.x), y: blend(y, to.y - at.y), at: to, time: now };
  }

  function follow(): void {
    const main = card();
    const held = grip.current;
    const [a, b] = [...down.current.values()];
    if (!main || !held || !a) return;
    if (b) {
      const z = (held.from.z * Math.hypot(a.x - b.x, a.y - b.y)) / held.apart;
      place(main, held, between(a, b), z < 1 ? 1 - (1 - z) * 0.4 : Math.min(z, LARGEST + (z - LARGEST) * 0.3), true);
      if (!getState().zoomed) setState({ zoomed: true });
    } else if (getState().zoomed) {
      clock(a);
      place(main, held, a, held.from.z, true);
    }
  }

  const end = (event: PointerEvent) => {
    if (!down.current.delete(event.pointerId)) return;
    const main = card();
    if (down.current.size) return regrip();
    grip.current = null;
    const held = swipe.current;
    swipe.current = null;
    if (strip.current) {
      strip.current.style.transition = "";
      strip.current.style.transform = "";
    }
    if (getState().zoomed) return void (main && dragged.current && release(main));
    if (!held || !dragged.current) return;
    if (held.dy > 130 && Math.abs(held.dx) < 90) closePhoto();
    else if (Math.abs(held.dx) > 60 && total > 1) stepPhoto(held.dx < 0 ? way() : -way());
  };

  /** A click or a tap enlarges the spot it is on, and the next one puts the photo back. */
  function enlarge(event: MouseEvent): void {
    const main = card();
    const box = main?.parentElement?.getBoundingClientRect();
    if (main && box && !zoomed) {
      // the keyboard clicks nowhere
      const at = event.detail
        ? { x: event.clientX, y: event.clientY }
        : { x: box.left + box.width / 2, y: box.top + box.height / 2 };
      place(main, { at, from: { z: 1, x: 0, y: 0 } }, at, 2.2, false);
    }
    setState({ zoomed: !zoomed });
  }

  return {
    strip,
    wasDrag: () => {
      const was = dragged.current;
      dragged.current = false;
      return was;
    },
    enlarge,
    handlers: {
      onPointerDown: (event: PointerEvent) => {
        if (event.button > 0) return;
        const at = { x: event.clientX, y: event.clientY };
        down.current.set(event.pointerId, at);
        regrip();
        // a second finger is never a tap or a swipe
        const more = down.current.size > 1;
        dragged.current = more;
        swipe.current = more ? null : { ...at, dx: 0, dy: 0 };
        if (more && strip.current) strip.current.style.transform = "";
      },
      onPointerMove: (event: PointerEvent) => {
        if (!down.current.has(event.pointerId)) return;
        const at = { x: event.clientX, y: event.clientY };
        down.current.set(event.pointerId, at);
        const held = swipe.current;
        if (held) {
          held.dx = at.x - held.x;
          held.dy = at.y - held.y;
          if (!dragged.current && Math.abs(held.dx) + Math.abs(held.dy) > 8) {
            dragged.current = true;
            // from here on it is no click, so it may follow the mouse out of the window
            event.currentTarget.setPointerCapture(event.pointerId);
          }
        }
        if (!dragged.current) return;
        if (getState().zoomed || down.current.size > 1) return follow();
        if (!strip.current || !held) return;
        strip.current.style.transition = "none";
        strip.current.style.transform = `translate3d(${held.dx}px,${Math.max(0, held.dy) * 0.5}px,0)`;
      },
      onPointerUp: end,
      onPointerCancel: end,
    },
  };
}
