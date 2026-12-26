import type { ReactNode } from "react";
import { IMAGE_TYPES } from "@/data/types";
import { shortDate } from "@/lib/dates";
import { cut, plural } from "@/lib/text";
import { THEME_PICTURES } from "@/lib/themes";
import { pickTheme } from "@/state/theme";
import { closeSheet } from "@/state/nav";
import { displayName, setState, type Sheet, useApp } from "@/state/store";
import { Key } from "../buttons";
import { Icon } from "../icon";
import { initialOf } from "../photos";
import { useDialog } from "./dialog";
import { FolderBody, folderTitle } from "./folder-body";
import { FacePreview } from "./light-sheet";
import { ThemePicture } from "./theme-picture";
import { Unfold } from "./unfold";
import { useProfile } from "./use-profile";
import { useSearch } from "./use-search";

/** The dialogs of spotlight, lights on, wax and landfill. */
export function GlowSheet({ sheet }: { sheet: Sheet }) {
  const search = sheet === "search";
  return (
    <div
      className="glowBackdrop"
      onClick={(event) => event.target === event.currentTarget && closeSheet()}
      style={{ alignItems: search ? "flex-start" : "center", paddingTop: search ? "max(76px, 12%)" : "84px" }}
    >
      <Body key={sheet} sheet={sheet} />
    </div>
  );
}

function Body({ sheet }: { sheet: Sheet }) {
  switch (sheet) {
    case "search":
      return <Search />;
    case "looks":
      return <Looks />;
    case "profile":
      return <Profile />;
    case "folder":
      return <Folders />;
    case "confirm":
      return <Confirm />;
  }
}

function Panel({ title, wide = false, children }: { title: string; wide?: boolean; children: ReactNode }) {
  const ref = useDialog<HTMLElement>();
  return (
    <section
      ref={ref}
      tabIndex={-1}
      className="sheet"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      style={{ width: `min(${wide ? 640 : 440}px, 100%)` }}
    >
      <div className="sheetHead">
        <h2>{title}</h2>
        <Key label="Close" icon="x" size={22} onClick={closeSheet} />
      </div>
      {children}
    </section>
  );
}

function Looks() {
  const theme = useApp((s) => s.theme);
  return (
    <Panel title="pick a theme" wide>
      <div className="lookGrid">
        {THEME_PICTURES.map((picture) => {
          const on = theme === picture.name;
          return (
            <button
              key={picture.name}
              type="button"
              className="lookPick"
              onClick={() => pickTheme(picture.name)}
              aria-pressed={on}
            >
              <ThemePicture
                picture={picture}
                radius="18px"
                ring={on ? "0 0 0 4px var(--panel), 0 0 0 8px var(--pInk)" : "none"}
              />
              {picture.name}
            </button>
          );
        })}
      </div>
    </Panel>
  );
}

function Search() {
  const { query, short, count, hits, open } = useSearch();
  return (
    <Panel title="search dumps" wide>
      <input
        data-first
        type="text"
        enterKeyHint="search"
        className="glowSearch"
        value={query}
        onChange={(event) => setState({ query: event.target.value })}
        aria-label="Search your dumps"
        placeholder="a word you remember"
      />
      <Unfold>
        <p className="found" role="status">
          {short ? "type at least two letters." : count ? plural(count, "dump") : "no dump has those words."}
        </p>
        {hits.map((dump) => (
          <button key={dump.id} type="button" className="foundRow" onClick={() => open(dump.id)}>
            <span>{shortDate(dump.date)}</span>
            <span>{cut(dump.body, 110)}</span>
          </button>
        ))}
      </Unfold>
    </Panel>
  );
}

function Folders() {
  const filing = useApp((s) => s.filing);
  return (
    <Panel title={folderTitle(filing)}>
      <FolderBody />
    </Panel>
  );
}

function Confirm() {
  const question = useApp((s) => s.ask);
  if (!question) return null;
  return (
    <Panel title={question.title}>
      <p className="sheetWords">{question.body}</p>
      <button type="button" className="binGo" onClick={question.yes} style={{ alignSelf: "flex-start" }}>
        <Icon name="trash" size={20} />
        {question.label}
      </button>
    </Panel>
  );
}

function Profile() {
  const form = useProfile();
  const { name, photo, busy } = form;
  const known = useApp(displayName);
  return (
    <Panel title="profile">
      <div className="faceRow">
        <span className="sideFace sheetFace" aria-hidden="true">
          {photo ? <FacePreview url={photo} /> : initialOf(name || known)}
        </span>
        <label className="key fileKey" title="Change your photo">
          <Icon name="camera" size={22} />
          <input
            type="file"
            accept={IMAGE_TYPES.join(",")}
            aria-label="Change your photo"
            disabled={busy}
            onChange={form.pick}
          />
        </label>
        {photo ? (
          <Key label="Remove your photo" icon="trash" className="bin show" disabled={busy} onClick={form.removePhoto} />
        ) : null}
      </div>
      <form
        className="glowForm"
        onSubmit={(event) => {
          event.preventDefault();
          void form.save();
        }}
      >
        <label className="field">
          name
          <span className="fieldIn">
            <input
              type="text"
              autoComplete="nickname"
              maxLength={60}
              value={name}
              onChange={(event) => form.setName(event.target.value)}
            />
          </span>
        </label>
        <p className="found" role={form.trouble ? "alert" : undefined}>
          {form.trouble || `signed in as ${form.email}`}
        </p>
        <button type="submit" className="pill dumpb" disabled={busy}>
          {busy ? "saving..." : "save"}
        </button>
      </form>
    </Panel>
  );
}
