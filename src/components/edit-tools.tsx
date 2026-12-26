import type { ChangeEvent, MouseEvent } from "react";
import { type Dump, MAX_PHOTOS } from "@/data/types";
import { isIsoDay } from "@/lib/dates";
import { askDelete, askDeletePhoto, attach, saveEdit, startEdit } from "@/state/dumps";
import { rig } from "@/state/rig";
import { folderName, setState, useApp } from "@/state/store";
import { ClipKey, fileLabel, Heart, Key } from "./buttons";
import { onSendKey } from "./composer-tools";
import { Icon } from "./icon";
import { Pic } from "./photos";

/** A click on a dump's words starts editing; selecting them or pressing a button does not. */
export const clickToEdit = (dump: Dump) => (event: MouseEvent) => {
  if ((event.target as Element).closest("button, input, label") || window.getSelection()?.toString()) return;
  startEdit(dump);
};

const stopEdit = () => setState({ edit: null });

/** Puts the caret at the end when the box opens. */
function focusEnd(box: HTMLTextAreaElement | null) {
  if (!box) return;
  box.focus({ preventScroll: true });
  box.setSelectionRange(box.value.length, box.value.length);
}

export function useEditBox() {
  const value = useApp((s) => s.editText);
  return {
    ref: focusEnd,
    "aria-label": "Edit this dump",
    // as tall as the words were, and it grows with them
    rows: 1,
    value,
    onKeyDown: onSendKey(saveEdit),
    onChange: (event: ChangeEvent<HTMLTextAreaElement>) => {
      setState({ editText: event.target.value });
      rig.stage?.tap();
    },
  };
}

/** The day to show on a dump: while it is being edited, the one just picked. */
export const useDay = (dump: Dump): string =>
  useApp((s) => (s.edit === dump.id && isIsoDay(s.editDate) ? s.editDate : dump.date));

/** Opens the phone's or the browser's own calendar. The day itself is already on the dump. */
function DateKey({ size }: { size: number }) {
  const value = useApp((s) => s.editDate);
  return (
    <span className="key dateKey" title="Change the date">
      <Icon name="cal" size={size} />
      <input
        type="date"
        aria-label="Date of this dump"
        value={value}
        max="9999-12-31"
        onChange={(event) => setState({ editDate: event.target.value })}
        // a finger opens the calendar by itself; a mouse would have to find the little arrow
        onClick={(event) => matchMedia("(pointer: fine)").matches && event.currentTarget.showPicker?.()}
      />
    </span>
  );
}

const clip = (dump: Dump) => (files: File[]) => void attach(dump, files);

/** The photos of the dump being edited, each with its way out, and room for more. */
export function EditPhotos({ dump }: { dump: Dump }) {
  const busy = useApp((s) => s.adding === dump.id);
  const { photos } = dump;
  if (!photos.length) return null;
  return (
    <div className="strip">
      {photos.map((photo, k) => (
        <span key={photo.path}>
          <Pic path={photo.path} alt={`Photo ${k + 1} of ${photos.length}`} />
          <button
            type="button"
            className="takeOff"
            aria-label={`Delete photo ${k + 1}`}
            title="Delete this photo"
            onClick={() => askDeletePhoto(dump, photo)}
          >
            <Icon name="x" size={14} />
          </button>
        </span>
      ))}
      {photos.length < MAX_PHOTOS ? (
        <ClipKey label="Put photos in this dump" className="stripAdd clipKey" size={20} busy={busy} pick={clip(dump)}>
          {photos.length} of {MAX_PHOTOS}
        </ClipKey>
      ) : null}
    </div>
  );
}

/** Folder, date and photos on one side, stop and save on the other. */
export function EditRow({ dump, size, save }: { dump: Dump; size: number; save: string }) {
  const folder = useApp((s) => folderName(s.folders, dump.folderId));
  const busy = useApp((s) => s.adding === dump.id);
  return (
    <>
      <span className="keys">
        <Key
          label={fileLabel(folder)}
          icon="folder"
          size={size}
          className="folderKey"
          onClick={() => setState({ sheet: "folder", filing: dump.id })}
        />
        <DateKey size={size} />
        {dump.photos.length ? null : (
          <ClipKey label="Put photos in this dump" size={size} busy={busy} pick={clip(dump)} />
        )}
      </span>
      <span className="keys">
        <Key label="Stop editing" icon="x" size={size} onClick={stopEdit} />
        <button type="button" className={save} onClick={saveEdit}>
          dump it.
        </button>
      </span>
    </>
  );
}

/** Heart, pencil, photos and folder together; the bin alone on the far side. */
export function ReadRow({ dump, heart, size }: { dump: Dump; heart: number; size: number }) {
  const folder = useApp((s) => folderName(s.folders, dump.folderId));
  const busy = useApp((s) => s.adding === dump.id);
  return (
    <>
      <span className="keys">
        <Heart dump={dump} size={heart} />
        <Key label="Edit this dump" icon="pen" size={size} className="editKey" onClick={() => startEdit(dump)} />
        <ClipKey label="Put photos in this dump" size={size} busy={busy} pick={clip(dump)} />
        {folder ? (
          <Key
            label={fileLabel(folder)}
            icon="folder"
            size={size}
            className="named"
            onClick={() => setState({ sheet: "folder", filing: dump.id })}
          >
            <span>{folder}</span>
          </Key>
        ) : null}
      </span>
      <Key label="Delete this dump" icon="trash" size={size} className="bin" onClick={() => askDelete(dump)} />
    </>
  );
}
