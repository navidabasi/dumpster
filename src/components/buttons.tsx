import type { ButtonHTMLAttributes, ReactNode } from "react";
import { type Dump, IMAGE_TYPES } from "@/data/types";
import type { IconName } from "@/lib/icons";
import { like } from "@/state/dumps";
import { Icon } from "./icon";

type Props = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "aria-label" | "title"> & {
  /** Read out loud, and shown on hover. */
  label: string;
  icon: IconName;
  size?: number;
  children?: ReactNode;
};

/** A button that is just an icon, sometimes with a word or a number next to it. */
export function Key({ label, icon, size = 20, className = "", children, ...rest }: Props) {
  return (
    <button type="button" className={`key ${className}`.trim()} aria-label={label} title={label} {...rest}>
      <Icon name={icon} size={size} />
      {children}
    </button>
  );
}

type Clip = {
  label: string;
  size: number;
  count?: number;
  busy: boolean;
  pick: (files: File[]) => void;
  className?: string;
  children?: ReactNode;
};

/** The paperclip: picks photos. */
export function ClipKey({ label, size, count, busy, pick, className = "key clipKey", children }: Clip) {
  return (
    <label className={className} title={label} aria-busy={busy}>
      <Icon name="clip" size={size} />
      {count ? <b className="cnt">{count}</b> : null}
      <input
        type="file"
        accept={IMAGE_TYPES.join(",")}
        multiple
        disabled={busy}
        aria-label={label}
        onChange={(event) => {
          pick([...(event.target.files ?? [])]);
          event.target.value = "";
        }}
      />
      {children}
    </label>
  );
}

export const heartLabel = (fav: boolean): string => (fav ? "Remove from favorites" : "Add to favorites");

export function Heart({ dump, size, className = "heartKey" }: { dump: Dump; size: number; className?: string }) {
  return (
    <Key
      label={heartLabel(dump.fav)}
      icon="heart"
      size={size}
      className={className}
      aria-pressed={dump.fav}
      onClick={(event) => {
        event.stopPropagation();
        like(dump.id, event.currentTarget);
      }}
    />
  );
}

export const fileLabel = (folder: string | null): string =>
  folder ? `In ${folder}. Change the folder` : "Put it in a folder";
