import { type CSSProperties, useEffect, useRef } from "react";
import type { Dump, Folder } from "@/data/types";
import type { IconName } from "@/lib/icons";
import type { Words } from "@/words";
import { askDeleteFolder } from "@/state/dumps";
import { useWords } from "@/state/lang";
import { showSift } from "@/state/nav";
import { setState, useApp } from "@/state/store";
import { hoursLeft } from "@/state/sharing";
import { Icon } from "./icon";
import { Face } from "./photos";

/** As many faces as fit behind a folder. The rest is a number. */
const FACES = 3;

type Row = { id: string | null; name: string; icon: IconName; count: number };

const rowsFor = (t: Words["timeline"], dumps: Dump[], theirs: Dump[], folders: Folder[]): Row[] => [
  { id: null, name: t.everything, icon: "lines", count: dumps.length },
  { id: "fav", name: t.favorites, icon: "heart", count: dumps.filter((dump) => dump.fav).length },
  ...folders.map((folder): Row => ({
    id: folder.id,
    name: folder.name,
    icon: folder.people ? "people" : "folder",
    count: [...dumps, ...theirs].filter((dump) => dump.folderId === folder.id).length,
  })),
];

/** What the timeline shows: everything, favorites, or one folder. */
export function Sift() {
  const on = useApp(
    (s) => s.photo === null && !s.gate && !s.visit && s.view !== "month" && s.dumps.length + s.theirs.length > 0,
  );
  const dumps = useApp((s) => s.dumps);
  const theirs = useApp((s) => s.theirs);
  const me = useApp((s) => s.account?.uid);
  const folders = useApp((s) => s.folders);
  const sift = useApp((s) => s.sift);
  const { num, timeline: t, people } = useWords();
  const strip = useRef<HTMLElement>(null);
  // on a phone they are in one line, and the chosen one, or the faces behind it, may be past its end
  useEffect(() => {
    const row = strip.current?.querySelector(".on")?.getBoundingClientRect();
    const box = strip.current?.getBoundingClientRect();
    const who = strip.current?.querySelector(".sfWho")?.getBoundingClientRect() ?? row;
    if (!row || !box || !who) return;
    const middle = (Math.min(row.left, who.left) + Math.max(row.right, who.right)) / 2;
    strip.current!.scrollBy({ left: middle - box.left - box.width / 2 });
  }, [on, sift]);
  if (!on) return null;
  const rows = rowsFor(t, dumps, theirs, folders);
  const folder = folders.find((other) => other.id === sift);
  const others = folder?.people?.filter(({ uid }) => uid !== me);
  // for the two keys of the chosen folder: right behind it
  const behind = { "--at": rows.findIndex((row) => row.id === sift) } as CSSProperties;
  return (
    <nav ref={strip} className="sift" aria-label={t.show}>
      {rows.map((row, k) => (
        <button
          key={row.id ?? "all"}
          style={{ "--at": k } as CSSProperties}
          type="button"
          className={`sf${row.id === "fav" ? " fv" : ""}${sift === row.id ? " on" : ""}`}
          onClick={() => showSift(row.id)}
          aria-pressed={sift === row.id}
        >
          <Icon name={row.icon} size={18} line />
          <span>{row.name}</span>
          <b>{num(row.count)}</b>
        </button>
      ))}
      <button
        type="button"
        className="sf"
        style={{ "--at": rows.length } as CSSProperties}
        onClick={() => setState({ sheet: "folder", filing: null })}
      >
        <Icon name="folderplus" size={18} />
        <span>{t.newFolder}</span>
        <b />
      </button>
      {folder ? (
        <button
          type="button"
          className="sf sfWho"
          style={behind}
          onClick={() => setState({ sheet: "people", about: folder.id })}
          aria-label={people.open(folder.name)}
          title={people.open(folder.name)}
        >
          {others ? (
            others.slice(0, FACES).map((person) => (
              <span key={person.uid} className="postFace">
                <Face person={person} />
              </span>
            ))
          ) : (
            <Icon name="people" size={20} line />
          )}
          {others && others.length > FACES ? (
            <span className="postFace more">
              <bdi dir="ltr">+{num(others.length - FACES)}</bdi>
            </span>
          ) : null}
          {folder.closes ? <b>{people.left(hoursLeft(folder.closes))}</b> : null}
        </button>
      ) : null}
      {folder && !folder.people ? (
        <button
          type="button"
          className="sf sfBin"
          style={behind}
          onClick={() => askDeleteFolder(folder)}
          aria-label={t.deleteFolder}
          title={t.deleteFolder}
        >
          <Icon name="trash" size={18} />
        </button>
      ) : null}
    </nav>
  );
}
