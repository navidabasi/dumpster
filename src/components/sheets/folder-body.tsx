import { useState } from "react";
import { type Folder, isMine, MAX_FOLDER_NAME } from "@/data/types";
import { dirOf } from "@/lib/text";
import { askDeleteFolder, fileInto, makeFolder } from "@/state/dumps";
import { useWords } from "@/state/lang";
import { showSift } from "@/state/nav";
import { others } from "@/state/sharing";
import { getState, setState, useApp } from "@/state/store";
import { Key } from "../buttons";
import { Icon } from "../icon";

type RowProps = { name: string; folder?: Folder; count?: number; on?: boolean; pick: () => void; bin?: () => void };

/** `on` is left out where nothing is being picked. */
function Row({ name, folder, count, on, pick, bin }: RowProps) {
  const { num, folder: t, people } = useWords();
  return (
    <div className={on ? "folderRow on" : "folderRow"}>
      <button type="button" className="riseRow" onClick={pick} aria-pressed={on}>
        <span>
          {name}
          {folder?.people ? <small>{others(folder)}</small> : null}
        </span>
        <b>{count === undefined ? null : num(count)}</b>
        {on === undefined ? null : <i>{on ? <Icon name="check" size={20} /> : null}</i>}
      </button>
      {folder && on === undefined ? (
        <Key
          label={people.open(name)}
          icon="people"
          size={20}
          onClick={() => setState({ sheet: "people", about: folder.id })}
        />
      ) : null}
      {bin ? <Key label={t.delete(name)} icon="trash" size={19} onClick={bin} /> : null}
    </div>
  );
}

/** Picks a folder for a dump, or just lists them. */
export function FolderBody() {
  const folders = useApp((s) => s.folders);
  const dumps = useApp((s) => s.dumps);
  const theirs = useApp((s) => s.theirs);
  const filing = useApp((s) => s.filing);
  const current = useApp((s) =>
    s.filing === "draft" ? s.draftFolder : (s.dumps.find((dump) => dump.id === s.filing)?.folderId ?? null),
  );
  const [name, setName] = useState("");
  const { folder: t, people } = useWords();
  const chosen = folders.find((folder) => folder.id === current);
  const inside = (id: string) => [...dumps, ...theirs].filter((dump) => dump.folderId === id).length;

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
          {filing ? <Row name={t.none} on={!current} pick={() => fileInto(null)} /> : null}
          {folders.map((folder) => (
            <Row
              key={folder.id}
              name={folder.name}
              folder={folder}
              count={inside(folder.id)}
              on={filing ? current === folder.id : undefined}
              pick={() => open(folder.id)}
              bin={filing || !isMine(folder) || folder.closes ? undefined : () => askDeleteFolder(folder, "folder")}
            />
          ))}
        </div>
      ) : (
        <p className="riseSoft">{t.empty}</p>
      )}
      {filing && folders.some((folder) => folder.people) ? (
        <p className="riseSoft">{chosen?.people ? people.willSee(others(chosen)) : people.onlyYou}</p>
      ) : null}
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
            placeholder={t.hint}
            aria-label={t.name}
            dir={dirOf(name)}
            enterKeyHint="done"
            maxLength={MAX_FOLDER_NAME}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          <Key label={t.create} icon="plus" type="submit" className="makeKey" disabled={!name.trim()} />
        </label>
      </form>
    </>
  );
}
