import type { ChangeEvent, KeyboardEvent } from "react";
import { addPhotos } from "@/state/draft";
import { dumpIt, likeDraft } from "@/state/dumps";
import { rig } from "@/state/rig";
import { folderName, setState, useApp } from "@/state/store";
import { ClipKey, heartLabel, Key } from "./buttons";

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
      <ClipKey label="Add photos" size={size} count={count} busy={busy} pick={addPhotos} />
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
