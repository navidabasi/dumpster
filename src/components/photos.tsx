"use client";
/* eslint-disable @next/next/no-img-element -- these are people's own photos, straight from their storage */

import type { CSSProperties, MouseEvent, UIEvent } from "react";
import type { Dump } from "@/data/types";
import { calm } from "@/state/rig";
import { removePhoto } from "@/state/draft";
import { ask } from "@/state/nav";
import { usePhotoUrl } from "@/state/photos";
import type { DraftPhoto } from "@/state/store";
import { displayName, useApp } from "@/state/store";
import { Icon } from "./icon";

/** A saved photo, by its path. */
export function Pic({ path, ...rest }: { path: string; alt: string; className?: string; style?: CSSProperties }) {
  const url = usePhotoUrl(path);
  return <img src={url} decoding="async" draggable={false} {...rest} alt={rest.alt} />;
}

/** Someone's photo, or the first letter of their name. */
export function Face() {
  const avatar = useApp((s) => s.profile?.avatarPath ?? null);
  const name = useApp(displayName);
  const signed = useApp((s) => s.account !== null);
  const url = usePhotoUrl(avatar);
  if (url) return <img className="facePic" src={url} alt="" />;
  return <>{signed ? initialOf(name) : "?"}</>;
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
  ask({
    title: "take this photo off?",
    body: "it only comes off this draft.",
    label: "take it off",
    icon: "x",
    yes: () => removePhoto(k),
  });
};

function TakeOff({ k }: { k: number }) {
  return (
    <button
      type="button"
      className="takeOff"
      onClick={askTakeOff(k)}
      aria-label="Take this photo off"
      title="Take this photo off"
    >
      <Icon name="x" size={16} />
    </button>
  );
}

/** The photos of a dump that is still being written. */
export function DraftDeal({ photos, style }: { photos: DraftPhoto[]; style?: CSSProperties }) {
  return (
    <div className="deal small in" data-n={photos.length} style={style}>
      {photos.map((photo, k) => (
        <span key={photo.id} className="snap" style={lie(k)}>
          <img src={photo.url} alt={`Photo ${k + 1} of this draft`} />
          <TakeOff k={k} />
        </span>
      ))}
    </div>
  );
}

const openLabel = (k: number, total: number): string => `Open photo ${k + 1} of ${total}`;

type Open = (k: number, from: Element) => void;

/** The photos of a saved dump, dealt out in a row. */
export function Deal({ dump, open }: { dump: Dump; open: Open }) {
  const { photos } = dump;
  return (
    <div className="deal" data-n={photos.length}>
      {photos.map((photo, k) => (
        <button
          key={photo.path}
          type="button"
          className="snap"
          aria-label={openLabel(k, photos.length)}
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
  const at = Math.round(reel.scrollLeft / Math.max(1, reel.clientWidth));
  const box = reel.parentElement;
  if (!box) return;
  box.style.setProperty("--at", String(at));
  box.dataset.end = at >= reel.children.length - 1 ? "1" : "0";
}

const turn = (by: number) => (event: MouseEvent) => {
  event.stopPropagation();
  const reel = event.currentTarget.parentElement?.querySelector(".reel");
  reel?.scrollBy({ left: by * reel.clientWidth, behavior: calm() ? "instant" : "smooth" });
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
  return (
    <div className="reelBox">
      <div className="reel" onScroll={onReelScroll}>
        {photos.map((photo, k) => (
          <span key={photo.id} className="slide">
            <img src={photo.url} alt={`Photo ${k + 1} of this draft`} />
            <TakeOff k={k} />
          </span>
        ))}
      </div>
      <Dots count={photos.length} />
    </div>
  );
}

export function Reel({ dump, open }: { dump: Dump; open: Open }) {
  const { photos } = dump;
  return (
    <div className="reelBox">
      <div className="reel" onScroll={onReelScroll}>
        {photos.map((photo, k) => (
          <button
            key={photo.path}
            type="button"
            className="slide"
            aria-label={openLabel(k, photos.length)}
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
          <button type="button" className="turn prev" onClick={turn(-1)} aria-label="Previous photo">
            <Icon name="left" size={18} />
          </button>
          <button type="button" className="turn next" onClick={turn(1)} aria-label="Next photo">
            <Icon name="right" size={18} />
          </button>
          <Dots count={photos.length} />
        </>
      ) : null}
    </div>
  );
}
