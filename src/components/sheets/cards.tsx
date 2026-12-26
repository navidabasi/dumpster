import { useEffect, useState } from "react";
import { IMAGE_TYPES } from "@/data/types";
import { shortDate } from "@/lib/dates";
import { around, cut, plural } from "@/lib/text";
import { THEME_PICTURES } from "@/lib/themes";
import { askSignOut, openGate } from "@/state/account";
import { closeSheet, showSift } from "@/state/nav";
import { displayName, setState, type Sheet, type State, useApp } from "@/state/store";
import { pickTheme } from "@/state/theme";
import { Key } from "../buttons";
import { Icon } from "../icon";
import { Face, initialOf, Pic } from "../photos";
import { RiseCard } from "../rise-card";
import { FolderBody, folderTitle } from "./folder-body";
import { HomeCard, HomeRow, useHomeCard } from "./home-card";
import { Peeps } from "./peeps";
import { ThemePicture } from "./theme-picture";
import { useProfile } from "./use-profile";
import { useSearch } from "./use-search";

/** The one card for everything: the menu, every question, folders, search and the profile. */
export function Cards() {
  const sheet = useApp((s) => s.sheet);
  const filing = useApp((s) => s.filing);
  const question = useApp((s) => s.ask?.title ?? "");
  const [holds, setHolds] = useState(sheet);
  if (sheet && sheet !== holds) setHolds(sheet);
  useFirstChoice();
  useHomeCard(quiet);

  const labels: Record<Sheet, string> = {
    menu: "Menu",
    hint: "Menu",
    looks: "pick a theme",
    search: "search dumps",
    profile: "profile",
    folder: folderTitle(filing),
    confirm: question,
    home: "keep dumpster close",
  };
  return (
    <RiseCard holds={sheet} close={closeSheet} gone={() => setHolds(null)} label={holds ? labels[holds] : ""}>
      {holds ? (
        <div key={holds} className={`riseBody ${holds}Card`} data-list>
          <Body holds={holds} />
        </div>
      ) : null}
    </RiseCard>
  );
}

function Body({ holds }: { holds: Sheet }) {
  switch (holds) {
    case "menu":
    case "hint":
      return <Menu hint={holds === "hint"} />;
    case "looks":
      return <Looks />;
    case "search":
      return <Search />;
    case "profile":
      return <Profile />;
    case "folder":
      return <Folders />;
    case "confirm":
      return <Confirm />;
    case "home":
      return <HomeCard />;
  }
}

function Head({ title }: { title: string }) {
  return (
    <div className="riseHead">
      <h2>{title}</h2>
      <Key label="Close" icon="x" size={22} onClick={closeSheet} />
    </div>
  );
}

const openProfile = () => setState({ sheet: "profile" });

/** No write, timeline or month in here: the tabs are always on the screen. */
function Menu({ hint }: { hint: boolean }) {
  const signed = useApp((s) => s.account !== null);
  const name = useApp(displayName);
  const theme = useApp((s) => s.theme);
  const favorites = useApp((s) => s.dumps.reduce((count, dump) => count + (dump.fav ? 1 : 0), 0));
  const folders = useApp((s) => s.folders.length);
  const loved = useApp((s) => s.view === "timeline" && s.sift === "fav");
  return (
    <>
      <div className="riseHead">
        <button
          type="button"
          className="riseMe"
          onClick={signed ? openProfile : openGate}
          aria-label={signed ? "Your profile" : undefined}
        >
          <span className="riseFace" aria-hidden="true">
            <Face />
          </span>
          <span className="riseName">{signed ? name : "sign up"}</span>
        </button>
        <Key label="Close the menu" icon="x" size={22} onClick={closeSheet} />
      </div>
      <div>
        <p className="themeLine">
          <span>theme</span>
          <span className="riseSoft">{theme}</span>
        </p>
        <div className="themeDots" role="group" aria-label="theme">
          {THEME_PICTURES.map((picture) => (
            <button
              key={picture.name}
              type="button"
              aria-label={picture.name}
              title={picture.name}
              aria-pressed={theme === picture.name}
              onClick={() => pickTheme(picture.name)}
            >
              <ThemePicture picture={picture} />
            </button>
          ))}
        </div>
        {hint ? <p className="themeHint">your theme lives here. change it any time.</p> : null}
      </div>
      <div className="riseRows">
        <button type="button" className="riseRow" onClick={() => (loved ? closeSheet() : showSift("fav"))}>
          <Icon name="heart" size={22} line />
          <span>favorites</span>
          <b>{favorites || ""}</b>
        </button>
        <button type="button" className="riseRow" onClick={() => setState({ sheet: "folder", filing: null })}>
          <Icon name="folder" size={22} line />
          <span>folders</span>
          <b>{folders || ""}</b>
        </button>
        <HomeRow />
        {signed ? (
          <button type="button" className="riseRow" onClick={askSignOut}>
            <Icon name="exit" size={22} line />
            <span>sign out</span>
          </button>
        ) : null}
      </div>
    </>
  );
}

/** The themes with their names, for someone choosing for the first time. The page above shows each one. */
function Looks() {
  const theme = useApp((s) => s.theme);
  const picking = useApp((s) => s.picking);
  return (
    <>
      <div className="riseHead">
        <h2>pick a theme</h2>
        {picking ? (
          <button type="button" className="riseGo" onClick={closeSheet}>
            keep this one
          </button>
        ) : (
          <Key label="Close" icon="x" size={22} onClick={closeSheet} />
        )}
      </div>
      <div className="themeGrid">
        {THEME_PICTURES.map((picture) => (
          <button
            key={picture.name}
            type="button"
            className="themePick"
            onClick={() => pickTheme(picture.name)}
            aria-pressed={theme === picture.name}
          >
            <ThemePicture picture={picture} />
            {picture.name}
          </button>
        ))}
      </div>
    </>
  );
}

/** Nobody is in the middle of anything. */
const quiet = (s: State): boolean =>
  s.phase === "idle" && !(s.gate || s.sheet || s.pop || s.edit || s.text || s.draft.length) && s.photo === null;

/** New people get to choose once their first dump is safe. */
function useFirstChoice(): void {
  const ready = useApp((s) => s.picking && s.dumps.length > 0 && quiet(s));
  useEffect(() => {
    if (!ready) return;
    const timer = setTimeout(() => setState({ sheet: "looks" }), 600);
    return () => clearTimeout(timer);
  }, [ready]);
}

/** A question before something goes, with the thing itself in view. */
function Confirm() {
  const question = useApp((s) => s.ask);
  if (!question) return null;
  const { dump, photo = dump?.photos[0], icon = "trash" } = question;
  const count = dump && !question.photo ? dump.photos.length : 0;
  return (
    <>
      <h2>{question.title}</h2>
      {dump ? (
        <div className="riseDump">
          {photo ? <Pic path={photo.path} alt="" /> : null}
          <p>
            <span className="riseSoft">
              {shortDate(dump.date)}
              {count ? `, ${plural(count, "photo")}` : ""}
            </span>
            <b>{cut(dump.body, 90)}</b>
          </p>
        </div>
      ) : null}
      <p className="riseSoft">{question.body}</p>
      <div className="riseTwo">
        <button type="button" className="riseGo quiet" onClick={closeSheet}>
          {question.no ?? "keep it"}
        </button>
        <button type="button" className="riseGo red" onClick={question.yes}>
          <Icon name={icon} size={20} />
          {question.label}
        </button>
      </div>
    </>
  );
}

function Folders() {
  const filing = useApp((s) => s.filing);
  return (
    <>
      <Head title={folderTitle(filing)} />
      <FolderBody />
    </>
  );
}

function Search() {
  const { query, words, short, count, hits, open } = useSearch();
  return (
    <>
      <div className="riseHead">
        <label className="riseField">
          <Icon name="search" size={20} />
          <input
            data-first
            type="text"
            enterKeyHint="search"
            placeholder="a word you remember"
            aria-label="Search dumps"
            value={query}
            onChange={(event) => setState({ query: event.target.value })}
          />
        </label>
        <Key label="Close" icon="x" size={22} onClick={closeSheet} />
      </div>
      <p className="riseSoft" role="status">
        {short ? "type at least two letters." : count ? plural(count, "dump") : "no dump has those words."}
      </p>
      <div className="riseRows riseList" data-list>
        {hits.map((dump) => {
          const [before, found, after] = around(dump.body, words, 130);
          return (
            <button key={dump.id} type="button" className="foundRow" onClick={() => open(dump.id)}>
              <span className="riseSoft">{shortDate(dump.date)}</span>
              <span>
                {before}
                <mark>{found}</mark>
                {after}
              </span>
            </button>
          );
        })}
      </div>
    </>
  );
}

function Profile() {
  const form = useProfile();
  const { name, photo, busy } = form;
  const known = useApp(displayName);
  return (
    <>
      <Head title="profile" />
      <div className="faceRow">
        <span className="riseFace" aria-hidden="true">
          {photo ? (
            // eslint-disable-next-line @next/next/no-img-element -- a file they just picked
            <img className="facePic" src={photo} alt="" />
          ) : (
            initialOf(name || known)
          )}
        </span>
        <label className="riseGo quiet fileKey">
          <Icon name="camera" size={20} />
          use a photo
          <input
            type="file"
            accept={IMAGE_TYPES.join(",")}
            aria-label="Change your photo"
            disabled={busy}
            onChange={form.pick}
          />
        </label>
        {photo ? <Key label="Remove your photo" icon="trash" disabled={busy} onClick={form.removePhoto} /> : null}
      </div>
      <Peeps chosen={form.peep} choose={form.pickPeep} busy={busy} />
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void form.save();
        }}
      >
        <label className="riseField">
          <span className="riseSoft">name</span>
          <input
            type="text"
            autoComplete="nickname"
            maxLength={60}
            value={name}
            onChange={(event) => form.setName(event.target.value)}
          />
        </label>
        <p className="riseSoft" role={form.trouble ? "alert" : undefined}>
          {form.trouble || `signed in as ${form.email}`}
        </p>
        <button type="submit" className="riseGo" disabled={busy}>
          {busy ? "saving..." : "save"}
        </button>
      </form>
    </>
  );
}
