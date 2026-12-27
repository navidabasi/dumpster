import type { ChangeEvent, MouseEvent } from "react";
import { type Dump, MAX_PHOTOS } from "@/data/types";
import { isIsoDay } from "@/lib/dates";
import { dirOf } from "@/lib/text";
import { askDelete, askDeletePhoto, attach, keepCopy, saveEdit, startEdit } from "@/state/dumps";
import { useWords } from "@/state/lang";
import { rig } from "@/state/rig";
import { folderName, setState, useApp } from "@/state/store";
import { ClipKey, Heart, Key } from "./buttons";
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
  const t = useWords().dump;
  return {
    ref: focusEnd,
    "aria-label": t.edit,
    dir: dirOf(value),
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
  const t = useWords().dump;
  return (
    <span className="key dateKey" title={t.changeDate}>
      <Icon name="cal" size={size} />
      <input
        type="date"
        aria-label={t.date}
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
  const t = useWords();
  const { photos } = dump;
  if (!photos.length) return null;
  return (
    <div className="strip">
      {photos.map((photo, k) => (
        <span key={photo.path}>
          <Pic path={photo.path} alt={t.photo.of(k + 1, photos.length)} />
          <button
            type="button"
            className="takeOff"
            aria-label={t.photo.deleteOne(k + 1)}
            title={t.photo.delete}
            onClick={() => askDeletePhoto(dump, photo)}
          >
            <Icon name="x" size={14} />
          </button>
        </span>
      ))}
      {photos.length < MAX_PHOTOS ? (
        <ClipKey label={t.dump.putPhotos} className="stripAdd clipKey" size={20} busy={busy} pick={clip(dump)}>
          {t.photo.count(photos.length, MAX_PHOTOS)}
        </ClipKey>
      ) : null}
    </div>
  );
}

/** Folder, date and photos on one side, stop and save on the other. */
export function EditRow({ dump, size, save }: { dump: Dump; size: number; save: string }) {
  const t = useWords();
  const folder = useApp((s) => folderName(s.folders, dump.folderId));
  const busy = useApp((s) => s.adding === dump.id);
  return (
    <>
      <span className="keys">
        <Key
          label={folder ? t.dump.inFolder(folder) : t.dump.putInFolder}
          icon="folder"
          size={size}
          className="folderKey"
          onClick={() => setState({ sheet: "folder", filing: dump.id })}
        />
        <DateKey size={size} />
        {dump.photos.length ? null : <ClipKey label={t.dump.putPhotos} size={size} busy={busy} pick={clip(dump)} />}
      </span>
      <span className="keys">
        <Key label={t.dump.stopEditing} icon="x" size={size} onClick={stopEdit} />
        <button type="button" className={save} onClick={saveEdit}>
          {t.write.dump}
        </button>
      </span>
    </>
  );
}

type RowProps = { dump: Dump; heart: number; size: number };

/** Somebody else's dump can only be looked at, and copied while the folder is shared. */
export function ReadRow(props: RowProps) {
  const t = useWords().dump;
  const { dump, size } = props;
  if (!dump.by) return <OwnRow {...props} />;
  // whoever came with a link has no dumps to put it in
  if (!dump.folderId) return null;
  return (
    <button type="button" className="key copyKey" onClick={() => void keepCopy(dump)}>
      <Icon name="down" size={size} />
      <span>{t.keepCopy}</span>
    </button>
  );
}

/** Heart, pencil, photos, link and folder together; the bin alone on the far side. */
function OwnRow({ dump, heart, size }: RowProps) {
  const t = useWords().dump;
  const folder = useApp((s) => folderName(s.folders, dump.folderId));
  const busy = useApp((s) => s.adding === dump.id);
  return (
    <>
      <span className="keys">
        <Heart dump={dump} size={heart} />
        <Key label={t.edit} icon="pen" size={size} className="editKey" onClick={() => startEdit(dump)} />
        <ClipKey label={t.putPhotos} size={size} busy={busy} pick={clip(dump)} />
        <Key
          label={dump.link ? t.shared : t.share}
          icon={dump.link ? "link" : "share"}
          size={size}
          onClick={() => setState({ sheet: "link", about: dump.id })}
        />
        {folder ? (
          <Key
            label={t.inFolder(folder)}
            icon="folder"
            size={size}
            className="named"
            onClick={() => setState({ sheet: "folder", filing: dump.id })}
          >
            <span>{folder}</span>
          </Key>
        ) : null}
      </span>
      <Key label={t.delete} icon="trash" size={size} className="bin" onClick={() => askDelete(dump)} />
    </>
  );
}
