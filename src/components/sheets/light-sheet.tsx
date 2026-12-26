import type { ReactNode } from "react";
import { IMAGE_TYPES } from "@/data/types";
import { longDate } from "@/lib/dates";
import { cut } from "@/lib/text";
import { THEME_PICTURES, THEMES } from "@/lib/themes";
import { pickTheme } from "@/state/theme";
import { closeSheet } from "@/state/nav";
import { displayName, folderName, setState, type Sheet, useApp } from "@/state/store";
import { Key } from "../buttons";
import { Icon } from "../icon";
import { initialOf } from "../photos";
import { useDialog } from "./dialog";
import { FolderBody, folderTitle } from "./folder-body";
import { ThemePicture } from "./theme-picture";
import { Unfold } from "./unfold";
import { useProfile } from "./use-profile";
import { useSearch } from "./use-search";

/** The dialogs of the default theme. */
export function LightSheet({ sheet }: { sheet: Sheet }) {
  const { day } = THEMES[useApp((s) => s.theme)];
  return (
    <div className={day ? "o day" : "o"} style={{ position: "static" }}>
      <div
        className={sheet === "search" ? "modalBackdrop pin" : "modalBackdrop"}
        onClick={(event) => event.target === event.currentTarget && closeSheet()}
      >
        <Body key={sheet} sheet={sheet} />
      </div>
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

function Card({
  title,
  close = "Close",
  className,
  children,
}: {
  title: string;
  close?: string;
  className: string;
  children: ReactNode;
}) {
  const ref = useDialog<HTMLElement>();
  return (
    <section ref={ref} tabIndex={-1} className={className} role="dialog" aria-modal="true" aria-label={title}>
      <div className="searchHeader">
        <h2>{title}</h2>
        <Key label={close} icon="x" className="xKey" onClick={closeSheet} />
      </div>
      {children}
    </section>
  );
}

function Search() {
  const ref = useDialog<HTMLElement>();
  const { query, short, hits, open } = useSearch();
  const folders = useApp((s) => s.folders);
  return (
    <section
      ref={ref}
      tabIndex={-1}
      className="modalCard searchCard"
      role="dialog"
      aria-modal="true"
      aria-label="search dumps"
    >
      <div className="searchRow">
        <span className="searchMark" aria-hidden="true">
          <Icon name="search" size={20} />
        </span>
        <input
          data-first
          type="text"
          enterKeyHint="search"
          className="searchInput"
          placeholder="search your dumps"
          aria-label="Search dumps"
          value={query}
          onChange={(event) => setState({ query: event.target.value })}
        />
        <Key label="Close" icon="x" className="xKey" onClick={closeSheet} />
      </div>
      <Unfold>
        {short || hits.length ? null : <p className="searchEmpty">no dump has those words.</p>}
        <div className="searchResults">
          {hits.map((dump) => {
            const folder = folderName(folders, dump.folderId);
            return (
              <button key={dump.id} type="button" className="searchResultItem" onClick={() => open(dump.id)}>
                <span className="searchResultDate">{longDate(dump.date)}</span>
                <span className="searchResultBody">{cut(dump.body, 183)}</span>
                {folder ? (
                  <span className="searchResultMeta">
                    <Icon name="folder" size={15} />
                    {folder}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </Unfold>
    </section>
  );
}

function Looks() {
  const theme = useApp((s) => s.theme);
  return (
    <Card title="theme" className="modalCard themeCard">
      <div className="themeGrid">
        {THEME_PICTURES.map((picture) => (
          <button
            key={picture.name}
            type="button"
            className="themePick"
            onClick={() => pickTheme(picture.name)}
            aria-pressed={theme === picture.name}
          >
            <ThemePicture picture={picture} radius="12px" />
            {picture.name}
          </button>
        ))}
      </div>
    </Card>
  );
}

function Folders() {
  const filing = useApp((s) => s.filing);
  return (
    <Card title={folderTitle(filing)} className="modalCard folderCard">
      <FolderBody />
    </Card>
  );
}

function Confirm() {
  const question = useApp((s) => s.ask);
  if (!question) return null;
  return (
    <Card title={question.title} close="Keep it" className="confirmCard">
      <p>{question.body}</p>
      <button type="button" className="binGo" onClick={question.yes}>
        <Icon name="trash" size={20} />
        {question.label}
      </button>
    </Card>
  );
}

function Profile() {
  const form = useProfile();
  const { name, photo, busy } = form;
  const known = useApp(displayName);
  return (
    <Card title="profile" className="modalCard profileCard">
      <div className="faceRow">
        <span className="faceBig" aria-hidden="true">
          {photo ? <FacePreview url={photo} /> : initialOf(name || known)}
        </span>
        <label className="key fileKey" title="Change your photo">
          <Icon name="camera" size={20} />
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
        className="profileForm"
        onSubmit={(event) => {
          event.preventDefault();
          void form.save();
        }}
      >
        <label className="fieldLabel" htmlFor="profile-name">
          name
        </label>
        <input
          id="profile-name"
          type="text"
          className="emailInput"
          placeholder="your name"
          autoComplete="nickname"
          maxLength={60}
          value={name}
          onChange={(event) => form.setName(event.target.value)}
        />
        <label className="fieldLabel" htmlFor="profile-email">
          email
        </label>
        <input id="profile-email" type="email" className="emailInput readOnlyInput" value={form.email} readOnly />
        <p className="helperText" role={form.trouble ? "alert" : undefined}>
          {form.trouble || "Photos can be JPG, PNG or WEBP, up to 5MB."}
        </p>
        <button type="submit" className="dumpIt sheetGo" disabled={busy}>
          {busy ? "saving..." : "save"}
        </button>
      </form>
    </Card>
  );
}

export function FacePreview({ url }: { url: string }) {
  // eslint-disable-next-line @next/next/no-img-element -- a file they just picked
  return <img className="facePic" src={url} alt="" />;
}
