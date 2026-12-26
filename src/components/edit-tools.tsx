import type { ChangeEvent } from "react";
import type { Dump } from "@/data/types";
import { askDelete, saveEdit, startEdit } from "@/state/dumps";
import { rig } from "@/state/rig";
import { folderName, setState, useApp } from "@/state/store";
import { fileLabel, Heart, Key } from "./buttons";
import { onSendKey } from "./composer-tools";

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
    value,
    onKeyDown: onSendKey(saveEdit),
    onChange: (event: ChangeEvent<HTMLTextAreaElement>) => {
      setState({ editText: event.target.value });
      rig.stage?.tap();
    },
  };
}

export function DateBox({ className, scheme }: { className: string; scheme?: "dark" | "light" }) {
  const value = useApp((s) => s.editDate);
  return (
    <input
      type="date"
      className={className}
      aria-label="Date of this dump"
      value={value}
      max="9999-12-31"
      onChange={(event) => setState({ editDate: event.target.value })}
      style={scheme ? { colorScheme: scheme } : undefined}
    />
  );
}

/** Folder and date on one side, stop and save on the other. */
export function EditRow({ dump, size, date, save }: { dump: Dump; size: number; date: React.ReactNode; save: string }) {
  const folder = useApp((s) => folderName(s.folders, dump.folderId));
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
        {date}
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

/** Heart, pencil and folder together; the bin alone on the far side. */
export function ReadRow({ dump, heart, size }: { dump: Dump; heart: number; size: number }) {
  const folder = useApp((s) => folderName(s.folders, dump.folderId));
  return (
    <>
      <span className="keys">
        <Heart dump={dump} size={heart} />
        <Key label="Edit this dump" icon="pen" size={size} className="editKey" onClick={() => startEdit(dump)} />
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
