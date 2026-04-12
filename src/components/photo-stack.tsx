"use client";
/* eslint-disable @next/next/no-img-element */

import type { CSSProperties } from "react";
import { useMemo, useState } from "react";
import clsx from "clsx";
import styles from "./photo-stack.module.css";

export type StackPhoto = {
  id: string;
  src: string;
  alt: string;
};

type PhotoStackProps = {
  photos: StackPhoto[];
  className?: string;
  onRemovePhoto?: (photoId: string) => void;
  onSelectPhoto?: (photoId: string) => void;
  disabled?: boolean;
};

export function PhotoStack({
  photos,
  className,
  onRemovePhoto,
  onSelectPhoto,
  disabled = false,
}: PhotoStackProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const activeId = useMemo(() => {
    if (photos.length === 0) return null;
    if (!selectedId) return photos[0].id;

    return photos.some((photo) => photo.id === selectedId) ? selectedId : photos[0].id;
  }, [photos, selectedId]);

  if (photos.length === 0) {
    return null;
  }

  return (
    <div
      className={clsx(styles.stack, className)}
      aria-label="Attached photo stack"
      data-photo-stack-root="true"
    >
      {photos.map((photo, index) => {
        const isActive = photo.id === activeId;
        const rotation = (index % 2 === 0 ? 1 : -1) * Math.max(3, 8 - index);
        const style = {
          "--stack-index": index,
          "--stack-rotation": `${rotation}deg`,
          "--stack-depth": photos.length - index,
        } as CSSProperties;

        return (
          <button
            key={photo.id}
            type="button"
            className={clsx(styles.photoCard, isActive && styles.active, disabled && styles.disabled)}
            style={style}
            onClick={() => {
              if (!disabled && isActive) {
                setSelectedId(photo.id);
                onSelectPhoto?.(photo.id);
              }
            }}
            aria-label={isActive ? "Selected photo" : "Select photo"}
          >
            <img src={photo.src} alt={photo.alt} className={styles.image} loading="lazy" decoding="async" />
            {onRemovePhoto ? (
              <span
                className={styles.remove}
                role="button"
                tabIndex={disabled ? -1 : 0}
                onClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  if (!disabled) {
                    onRemovePhoto(photo.id);
                  }
                }}
                onKeyDown={(event) => {
                  if (disabled) return;
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    onRemovePhoto(photo.id);
                  }
                }}
                aria-label="Remove photo"
              >
                x
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
