import type { Dump, Folder } from "@/data/types";
import type { IconName } from "@/lib/icons";
import { askDeleteFolder } from "@/state/dumps";
import { showSift } from "@/state/nav";
import { isPage, setState, useApp } from "@/state/store";
import { Icon } from "./icon";

type Row = { id: string | null; name: string; icon: IconName; count: number };

const rowsFor = (dumps: Dump[], folders: Folder[]): Row[] => [
  { id: null, name: "everything", icon: "lines", count: dumps.length },
  { id: "fav", name: "favorites", icon: "heart", count: dumps.filter((dump) => dump.fav).length },
  ...folders.map((folder): Row => ({
    id: folder.id,
    name: folder.name,
    icon: "folder",
    count: dumps.filter((dump) => dump.folderId === folder.id).length,
  })),
];

/** What the timeline shows: everything, favorites, or one folder. */
export function Sift() {
  const on = useApp(
    (s) =>
      s.photo === null && !s.gate && s.dumps.length > 0 && (isPage(s) ? s.view !== "month" : s.view === "timeline"),
  );
  const dumps = useApp((s) => s.dumps);
  const folders = useApp((s) => s.folders);
  const sift = useApp((s) => s.sift);
  if (!on) return null;
  const folder = folders.find((other) => other.id === sift);
  return (
    <nav className="sift" aria-label="Show in the timeline">
      {rowsFor(dumps, folders).map((row) => (
        <button
          key={row.id ?? "all"}
          type="button"
          className={`sf${row.id === "fav" ? " fv" : ""}${sift === row.id ? " on" : ""}`}
          onClick={() => showSift(row.id)}
          aria-pressed={sift === row.id}
        >
          <Icon name={row.icon} size={18} line />
          <span>{row.name}</span>
          <b>{row.count}</b>
        </button>
      ))}
      <button type="button" className="sf" onClick={() => setState({ sheet: "folder", filing: null })}>
        <Icon name="folderplus" size={18} />
        <span>new folder</span>
        <b />
      </button>
      {folder ? (
        <button
          type="button"
          className="sf sfBin"
          onClick={() => askDeleteFolder(folder)}
          aria-label="Delete this folder"
          title="Delete this folder"
        >
          <Icon name="trash" size={18} />
        </button>
      ) : null}
    </nav>
  );
}
