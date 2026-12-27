import type { ChangeEvent, KeyboardEvent } from "react";
import { dirOf } from "@/lib/text";
import { addPhotos } from "@/state/draft";
import { dumpIt, likeDraft } from "@/state/dumps";
import { useWords } from "@/state/lang";
import { rig } from "@/state/rig";
import { folderName, setState, useApp } from "@/state/store";
import { ClipKey, Key } from "./buttons";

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
  const t = useWords().write;
  const hint = useApp((s) => s.hint);
  const text = useApp((s) => s.text);
  const busy = useApp((s) => s.phase === "melting");
  return {
    text,
    busy,
    box: {
      id: COMPOSER_ID,
      placeholder: hint === null ? "" : t.hints[hint % t.hints.length],
      dir: dirOf(text),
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
  const t = useWords();

  return (
    <span className={className ? `keys ${className}` : "keys"}>
      <Key
        label={fav ? t.dump.unlike : t.dump.like}
        icon="heart"
        size={heart}
        className="heartKey"
        aria-pressed={fav}
        disabled={busy}
        onClick={(event) => likeDraft(event.currentTarget)}
      />
      <ClipKey label={t.write.addPhotos} size={size} count={count} busy={busy} pick={addPhotos} />
      <Key
        label={folder ? t.write.goesIn(folder) : t.dump.putInFolder}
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
