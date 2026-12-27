"use client";
/* eslint-disable @next/next/no-img-element -- these are people's own photos, straight from their storage */

import {
  type CSSProperties,
  type MouseEvent,
  type PointerEvent,
  type RefObject,
  type UIEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import type { Dump, Person } from "@/data/types";
import { useWords } from "@/state/lang";
import { calm, way } from "@/state/rig";
import { removePhoto } from "@/state/draft";
import { ask } from "@/state/nav";
import { wordsNow } from "@/state/lang";
import { usePhotoUrl } from "@/state/photos";
import type { DraftPhoto } from "@/state/store";
import { displayName, useApp, writerOf } from "@/state/store";
import { nameOf, showPerson } from "@/state/sharing";
import { Icon } from "./icon";

/** Turns true a screen before it comes into view, so a slow connection only carries what someone gets to see. */
function useNear(ref: RefObject<Element | null>): boolean {
  const [near, setNear] = useState(false);
  useEffect(() => {
    if (!ref.current) return;
    const watch = new IntersectionObserver(([entry]) => entry.isIntersecting && setNear(true), { rootMargin: "100%" });
    watch.observe(ref.current);
    return () => watch.disconnect();
  }, [ref]);
  return near;
}

/** A saved photo, by its path. */
export function Pic({ path, ...rest }: { path: string; alt: string; className?: string; style?: CSSProperties }) {
  const ref = useRef<HTMLImageElement>(null);
  const url = usePhotoUrl(useNear(ref) ? path : null);
  return <img ref={ref} src={url} decoding="async" draggable={false} {...rest} alt={rest.alt} />;
}

/** Someone's photo, or the first letter of their name. Their own when nobody is named. */
export function Face({ person }: { person?: Person }) {
  const avatar = useApp((s) => (person ?? s.profile)?.avatarPath ?? null);
  const own = useApp(displayName);
  const name = person ? nameOf(person) : own;
  const signed = useApp((s) => person !== undefined || s.account !== null);
  const url = usePhotoUrl(avatar);
  if (url) return <img className="facePic" src={url} alt="" />;
  return <>{signed ? initialOf(name) : "?"}</>;
}

/** Whose dump it is, when it is somebody else's. */
export function Writer({ dump }: { dump: Dump }) {
  const person = useApp((s) => writerOf(s, dump));
  if (!person) return null;
  return <PersonKey person={person} folder={dump.folderId} />;
}

/** Someone's face and name, which lead to their profile in that folder. */
export function PersonKey({ person, folder }: { person: Person; folder: string | null }) {
  const { profileOf } = useWords().people;
  return (
    <button
      type="button"
      className="writer"
      aria-label={profileOf(nameOf(person))}
      onClick={() => showPerson(folder, person.uid)}
    >
      <span className="postFace" aria-hidden="true">
        <Face person={person} />
      </span>
      <b>{nameOf(person)}</b>
    </button>
  );
}

export const initialOf = (name: string): string => [...name.trim()][0] ?? "?";

/** Photos lie in a row, each a little crooked. */
const lie = (k: number): CSSProperties =>
  ({
    "--k": k,
    "--r": `${[-2.2, 1.6, -1.2, 2.4, -1.8][k % 5]}deg`,
    "--y": `${[0, 7, 1, 8, 3][k % 5]}px`,
  }) as CSSProperties;

const askTakeOff = (k: number) => (event: MouseEvent) => {
  event.stopPropagation();
  const t = wordsNow().ask;
  ask({
    title: t.takeOff,
    body: t.takeOffDraft,
    label: t.takeItOff,
    icon: "x",
    yes: () => removePhoto(k),
  });
};

function TakeOff({ k }: { k: number }) {
  const t = useWords().photo;
  return (
    <button type="button" className="takeOff" onClick={askTakeOff(k)} aria-label={t.takeOff} title={t.takeOff}>
      <Icon name="x" size={16} />
    </button>
  );
}

/** The photos of a dump that is still being written. */
export function DraftDeal({ photos, style }: { photos: DraftPhoto[]; style?: CSSProperties }) {
  const t = useWords().photo;
  return (
    <div className="deal small in" data-n={photos.length} style={style}>
      {photos.map((photo, k) => (
        <span key={photo.id} className="snap" style={lie(k)}>
          <img src={photo.url} alt={t.ofDraft(k + 1)} />
          <TakeOff k={k} />
        </span>
      ))}
    </div>
  );
}

/** Which of these lies under `x`, whatever way they have been pushed since. */
export function nearest(all: Iterable<HTMLElement>, x: number): number | null {
  let found: number | null = null;
  let least = 0.6;
  [...all].forEach((one, k) => {
    const { left, width } = one.getBoundingClientRect();
    const away = Math.abs(x - left - width / 2) / width;
    if (away < least) [found, least] = [k, away];
  });
  return found;
}

/** Slide over the photos, and whichever is under the pointer comes up while the others make room. */
let slideFrom = 0;
const slideOver = {
  onPointerDown: (event: PointerEvent) => void (slideFrom = event.clientX),
  onPointerMove({ currentTarget, clientX, pointerType }: PointerEvent) {
    const deal = currentTarget as HTMLElement;
    // a finger may only be on its way down the page
    if (pointerType !== "mouse" && !deal.dataset.over && Math.abs(clientX - slideFrom) < 7) return;
    deal.dataset.over = "1";
    const start = deal.getBoundingClientRect().left + deal.clientLeft;
    for (const snap of deal.children as Iterable<HTMLElement> & HTMLCollection) {
      const { offsetLeft: left, offsetWidth: wide, style } = snap as HTMLElement;
      const away = (clientX - start - left - wide / 2) / wide;
      const up = Math.min(1, Math.max(0, 1.4 - Math.abs(away)));
      style.setProperty("--up", up.toFixed(2));
      style.setProperty("--push", `${(Math.min(1, Math.max(-1, -away)) * (1 - up) * 12).toFixed(1)}px`);
    }
  },
  onPointerUp: ({ currentTarget, pointerType }: PointerEvent) => {
    if (pointerType !== "mouse") delete (currentTarget as HTMLElement).dataset.over;
  },
  onPointerCancel: ({ currentTarget }: PointerEvent) => void delete (currentTarget as HTMLElement).dataset.over,
  onPointerLeave: ({ currentTarget }: PointerEvent) => void delete (currentTarget as HTMLElement).dataset.over,
};

type Open = (k: number, from: Element) => void;

/** The photos of a saved dump, dealt out in a row. */
export function Deal({ dump, open }: { dump: Dump; open: Open }) {
  const t = useWords().photo;
  const { photos } = dump;
  return (
    <div className="deal" data-n={photos.length} {...slideOver}>
      {photos.map((photo, k) => (
        <button
          key={photo.path}
          type="button"
          className="snap"
          aria-label={t.open(k + 1, photos.length)}
          style={lie(k)}
          onClick={(event) => {
            event.stopPropagation();
            open(k, event.currentTarget);
          }}
        >
          <Pic path={photo.path} alt="" />
        </button>
      ))}
    </div>
  );
}

// ---- prints: one photo at a time, swiped like a post

function onReelScroll({ currentTarget: reel }: UIEvent<HTMLDivElement>) {
  const at = Math.round(Math.abs(reel.scrollLeft) / Math.max(1, reel.clientWidth));
  const box = reel.parentElement;
  if (!box) return;
  box.style.setProperty("--at", String(at));
  box.dataset.end = at >= reel.children.length - 1 ? "1" : "0";
}

const turn = (by: number) => (event: MouseEvent) => {
  event.stopPropagation();
  const reel = event.currentTarget.parentElement?.querySelector(".reel");
  reel?.scrollBy({ left: by * way() * reel.clientWidth, behavior: calm() ? "instant" : "smooth" });
};

function Dots({ count }: { count: number }) {
  return (
    <span className="dots" aria-hidden="true">
      {Array.from({ length: count }, (_, k) => (
        <i key={k} />
      ))}
      <b />
    </span>
  );
}

export function DraftReel({ photos }: { photos: DraftPhoto[] }) {
  const t = useWords().photo;
  return (
    <div className="reelBox">
      <div className="reel" onScroll={onReelScroll}>
        {photos.map((photo, k) => (
          <span key={photo.id} className="slide">
            <img src={photo.url} alt={t.ofDraft(k + 1)} />
            <TakeOff k={k} />
          </span>
        ))}
      </div>
      <Dots count={photos.length} />
    </div>
  );
}

export function Reel({ dump, open }: { dump: Dump; open: Open }) {
  const t = useWords().photo;
  const { photos } = dump;
  return (
    <div className="reelBox">
      <div className="reel" onScroll={onReelScroll}>
        {photos.map((photo, k) => (
          <button
            key={photo.path}
            type="button"
            className="slide"
            aria-label={t.open(k + 1, photos.length)}
            onClick={(event) => {
              event.stopPropagation();
              open(k, event.currentTarget);
            }}
          >
            <Pic path={photo.path} alt="" />
          </button>
        ))}
      </div>
      {photos.length > 1 ? (
        <>
          <button type="button" className="turn prev" onClick={turn(-1)} aria-label={t.previous}>
            <Icon name="left" size={18} />
          </button>
          <button type="button" className="turn next" onClick={turn(1)} aria-label={t.next}>
            <Icon name="right" size={18} />
          </button>
          <Dots count={photos.length} />
        </>
      ) : null}
    </div>
  );
}
