import { type CSSProperties, type PointerEvent, useEffect, useRef } from "react";
import { type Dump, extensionFor } from "@/data/types";
import { shortDate } from "@/lib/dates";
import { cut } from "@/lib/text";
import type { Theme } from "@/lib/themes";
import { askDeletePhoto, like } from "@/state/dumps";
import { closePhoto, stepPhoto } from "@/state/nav";
import { usePhotoUrl } from "@/state/photos";
import { setState, useApp } from "@/state/store";
import { heartLabel } from "./buttons";
import { Icon } from "./icon";
import { Pic } from "./photos";

/** The photos of one dump, big, over whatever theme is on. */
export function Viewer({ dump, at, theme }: { dump: Dump; at: number; theme: Theme }) {
  const land = useApp((s) => s.theme === "landfill");
  const zoomed = useApp((s) => s.zoomed);
  const leaving = useApp((s) => s.leaving);
  const from = useApp((s) => s.from);
  const { photos } = dump;
  const photo = photos[at];
  const url = usePhotoUrl(photo.path);
  const { strip, wasDrag, handlers } = useDrag(photos.length);
  const day = shortDate(dump.date);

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
        aria-label="Photos in this dump"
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
              transform: `translate(calc(-50% + var(--o) * var(--vstep)), calc(-50% + ${Math.abs(o) * 22}px)) rotate(${main ? 0 : o < 0 ? -6 : 6}deg) scale(${main ? 1 : 0.62})`,
            } as CSSProperties;
            return (
              <button
                key={each.path}
                type="button"
                className={main ? `vp main${from ? " fly" : ""}` : "vp"}
                aria-label={main ? (zoomed ? "Zoom out" : "Zoom in") : `Show photo ${k + 1}`}
                style={style}
                onClick={() => {
                  if (wasDrag()) return;
                  if (main) setState({ zoomed: !zoomed });
                  else stepPhoto(o);
                }}
              >
                <span className="vcard" data-tilt={main ? "1" : undefined} data-zoom={main && zoomed ? "1" : "0"}>
                  <Pic path={each.path} alt={`Photo ${k + 1} of ${photos.length}, ${day}`} />
                  <span className="script vcap">{day}</span>
                  <span className="vshine" aria-hidden="true" />
                </span>
              </button>
            );
          })}
        </div>
      </div>
      <button
        type="button"
        className="vb vbin"
        onClick={() => askDeletePhoto(dump, photo)}
        aria-label="Delete this photo"
        title="Delete this photo"
      >
        <Icon name="trash" size={20} />
      </button>
      <button type="button" className="vb vclose" onClick={closePhoto} aria-label="Close photos" title="Close photos">
        <Icon name="x" size={20} />
      </button>
      <div className="vdock">
        <button type="button" className="vwords words" onClick={closePhoto}>
          <span>{cut(dump.body, 84)}</span>
        </button>
        <div className="vthumbs">
          {photos.length > 1 ? (
            <>
              <button
                type="button"
                className="vb"
                onClick={() => stepPhoto(-1)}
                aria-label="Previous photo"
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
                    aria-label={`Photo ${k + 1}`}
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
                aria-label="Next photo"
                style={{ opacity: at === photos.length - 1 ? 0.3 : 1 }}
              >
                <Icon name="right" size={20} />
              </button>
            </>
          ) : null}
        </div>
        <div className="vacts">
          <button
            type="button"
            className="vb vlike"
            onClick={(event) => like(dump.id, event.currentTarget)}
            aria-pressed={dump.fav}
            aria-label={heartLabel(dump.fav)}
            title={heartLabel(dump.fav)}
          >
            <Icon name="heart" size={22} />
          </button>
          <a
            className="vb"
            href={url}
            download={`dump-${dump.date}-${at + 1}.${extensionFor(photo.type)}`}
            aria-label="Save this photo"
            title="Save this photo"
          >
            <Icon name="down" size={20} />
          </a>
        </div>
        <span aria-live="polite" className="vsr">
          {at + 1} of {photos.length}
        </span>
      </div>
    </>
  );
}

/** Swipe sideways for the next photo, down to put them away. */
function useDrag(total: number) {
  const strip = useRef<HTMLDivElement>(null);
  const hold = useRef<{ x: number; y: number; dx: number; dy: number; moved: boolean } | null>(null);
  const dragged = useRef(false);
  const zoomed = useApp((s) => s.zoomed);

  // zooming in while a finger is down must not leave the strip pushed aside
  useEffect(() => {
    if (strip.current) strip.current.style.transform = "";
  }, [zoomed]);

  const end = () => {
    const held = hold.current;
    hold.current = null;
    if (!held) return;
    dragged.current = held.moved;
    if (strip.current) {
      strip.current.style.transition = "";
      strip.current.style.transform = "";
    }
    if (!held.moved || zoomed) return;
    if (held.dy > 130 && Math.abs(held.dx) < 90) closePhoto();
    else if (Math.abs(held.dx) > 60 && total > 1) stepPhoto(held.dx < 0 ? 1 : -1);
  };

  return {
    strip,
    wasDrag: () => {
      const was = dragged.current;
      dragged.current = false;
      return was;
    },
    handlers: {
      onPointerDown: ({ clientX: x, clientY: y }: PointerEvent) => {
        dragged.current = false;
        hold.current = { x, y, dx: 0, dy: 0, moved: false };
      },
      onPointerMove: (event: PointerEvent) => {
        const held = hold.current;
        if (!held) return;
        held.dx = event.clientX - held.x;
        held.dy = event.clientY - held.y;
        if (Math.abs(held.dx) + Math.abs(held.dy) > 8) held.moved = true;
        if (!strip.current || !held.moved || zoomed) return;
        strip.current.style.transition = "none";
        strip.current.style.transform = `translate3d(${held.dx}px,${Math.max(0, held.dy) * 0.5}px,0)`;
      },
      onPointerUp: end,
      onPointerCancel: end,
    },
  };
}
