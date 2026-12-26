import type { ChangeEvent, KeyboardEvent } from "react";
import { IMAGE_TYPES } from "@/data/types";
import { playStartup } from "@/lib/startup-sound";
import { addPhotos } from "@/state/draft";
import { dumpIt, likeDraft } from "@/state/dumps";
import { rig } from "@/state/rig";
import { folderName, setState, useApp } from "@/state/store";
import { heartLabel, Key } from "./buttons";
import { Icon } from "./icon";

export const COMPOSER_ID = "dumpster-composer";

/** Ctrl/Cmd + Enter, wherever a dump is being written. */
export const onSendKey = (send: () => void) => (event: KeyboardEvent) => {
  if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
    event.preventDefault();
    send();
  }
};

/** What the writing box of every theme does. */
export function useComposer() {
  const text = useApp((s) => s.text);
  const busy = useApp((s) => s.phase === "melting");
  return {
    text,
    busy,
    box: {
      id: COMPOSER_ID,
      placeholder: "brain feels messy today...",
      value: text,
      readOnly: busy,
      onClick: playStartup,
      onKeyDown: onSendKey(() => void dumpIt()),
      onChange: (event: ChangeEvent<HTMLTextAreaElement>) => {
        setState({ text: event.target.value });
        rig.stage?.tap();
      },
    },
  };
}

/** Heart, photos and folder, next to each other in every theme. */
export function ComposerKeys({ heart, size, className }: { heart: number; size: number; className?: string }) {
  const fav = useApp((s) => s.draftFav);
  const count = useApp((s) => s.draft.length);
  const folder = useApp((s) => folderName(s.folders, s.draftFolder));
  const busy = useApp((s) => s.phase === "melting");

  function pick(event: ChangeEvent<HTMLInputElement>) {
    addPhotos([...(event.target.files ?? [])]);
    event.target.value = "";
  }

  return (
    <span className={className ? `keys ${className}` : "keys"}>
      <Key
        label={heartLabel(fav)}
        icon="heart"
        size={heart}
        className="heartKey"
        aria-pressed={fav}
        disabled={busy}
        onClick={(event) => likeDraft(event.currentTarget)}
      />
      <label className="key clipKey" title="Add photos">
        <Icon name="clip" size={size} />
        {count ? <b className="cnt">{count}</b> : null}
        <input
          type="file"
          accept={IMAGE_TYPES.join(",")}
          multiple
          disabled={busy}
          onChange={pick}
          aria-label="Add photos"
        />
      </label>
      <Key
        label={folder ? `Goes in ${folder}. Change the folder` : "Put it in a folder"}
        icon="folder"
        size={size}
        disabled={busy}
        onClick={() => setState({ sheet: "folder", filing: "draft" })}
      >
        {folder ? <span>{folder}</span> : null}
      </Key>
    </span>
  );
}
