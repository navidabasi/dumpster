import { useState } from "react";
import { MAX_FOLDER_NAME } from "@/data/types";
import { askDeleteFolder, fileInto, makeFolder } from "@/state/dumps";
import { showSift } from "@/state/nav";
import { getState, setState, useApp } from "@/state/store";
import { Key } from "../buttons";
import { Icon } from "../icon";

export const folderTitle = (filing: string | null): string => (filing ? "put it in a folder" : "folders");

/** Picks a folder for a dump, or just lists them. Looks the same in every theme. */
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
        <div className="folderList">
          {folders.map((folder) => {
            const on = filing !== null && current === folder.id;
            return (
              <div key={folder.id} className={on ? "folderRow on" : "folderRow"}>
                <button type="button" className="folderPick" onClick={() => open(folder.id)} aria-pressed={on}>
                  <Icon name={on ? "check" : "folder"} size={20} />
                  <span>{folder.name}</span>
                  <b>{dumps.filter((dump) => dump.folderId === folder.id).length}</b>
                </button>
                <Key
                  label={`Delete the folder ${folder.name}`}
                  icon="trash"
                  size={18}
                  className="bin show"
                  onClick={() => askDeleteFolder(folder, "folder")}
                />
              </div>
            );
          })}
          {filing && current ? (
            <div className="folderRow">
              <button type="button" className="folderPick" onClick={() => fileInto(null)} aria-pressed={false}>
                <Icon name="nofolder" size={20} />
                <span>no folder</span>
                <b />
              </button>
            </div>
          ) : null}
        </div>
      ) : (
        <p className="folderNone">no folders yet. name your first one.</p>
      )}
      <form
        className="folderNew"
        onSubmit={(event) => {
          event.preventDefault();
          make();
        }}
      >
        <span className="folderMark" aria-hidden="true">
          <Icon name="folderplus" size={20} />
        </span>
        <input
          type="text"
          placeholder="name a new folder"
          aria-label="New folder name"
          maxLength={MAX_FOLDER_NAME}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <button
          type="submit"
          className="goKey"
          disabled={!name.trim()}
          aria-label="Create folder"
          title="Create folder"
        >
          <Icon name="plus" size={20} />
        </button>
      </form>
    </>
  );
}
