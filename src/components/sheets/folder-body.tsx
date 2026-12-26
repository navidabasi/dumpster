import { useState } from "react";
import { MAX_FOLDER_NAME } from "@/data/types";
import { askDeleteFolder, fileInto, makeFolder } from "@/state/dumps";
import { showSift } from "@/state/nav";
import { getState, setState, useApp } from "@/state/store";
import { Key } from "../buttons";
import { Icon } from "../icon";

export const folderTitle = (filing: string | null): string => (filing ? "put it in a folder" : "folders");

type RowProps = { name: string; count?: number; on?: boolean; pick: () => void; bin?: () => void };

/** `on` is left out where nothing is being picked. */
function Row({ name, count, on, pick, bin }: RowProps) {
  return (
    <div className={on ? "folderRow on" : "folderRow"}>
      <button type="button" className="riseRow" onClick={pick} aria-pressed={on}>
        <span>{name}</span>
        <b>{count}</b>
        {on === undefined ? null : <i>{on ? <Icon name="check" size={20} /> : null}</i>}
      </button>
      {bin ? <Key label={`Delete the folder ${name}`} icon="trash" size={19} onClick={bin} /> : null}
    </div>
  );
}

/** Picks a folder for a dump, or just lists them. */
export function FolderBody() {
  const folders = useApp((s) => s.folders);
  const dumps = useApp((s) => s.dumps);
  const filing = useApp((s) => s.filing);
  const current = useApp((s) =>
    s.filing === "draft" ? s.draftFolder : (s.dumps.find((dump) => dump.id === s.filing)?.folderId ?? null),
  );
  const [name, setName] = useState("");

  function open(id: string) {
    if (filing) return fileInto(id);
    setState({ sheet: null });
    if (getState().sift !== id || getState().view !== "timeline") showSift(id);
  }

  function make() {
    const id = makeFolder(name);
    setName("");
    if (id && filing) fileInto(id);
  }

  return (
    <>
      {folders.length ? (
        <div className="riseRows riseList" data-list>
          {filing ? <Row name="no folder" on={!current} pick={() => fileInto(null)} /> : null}
          {folders.map((folder) => (
            <Row
              key={folder.id}
              name={folder.name}
              count={dumps.filter((dump) => dump.folderId === folder.id).length}
              on={filing ? current === folder.id : undefined}
              pick={() => open(folder.id)}
              bin={filing ? undefined : () => askDeleteFolder(folder, "folder")}
            />
          ))}
        </div>
      ) : (
        <p className="riseSoft">no folders yet. name your first one.</p>
      )}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          make();
        }}
      >
        <label className="riseField">
          <Icon name="folderplus" size={22} />
          <input
            type="text"
            placeholder="name a new folder"
            aria-label="New folder name"
            enterKeyHint="done"
            maxLength={MAX_FOLDER_NAME}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          <Key label="Create folder" icon="plus" type="submit" className="makeKey" disabled={!name.trim()} />
        </label>
      </form>
    </>
  );
}
