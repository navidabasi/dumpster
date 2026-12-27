import { useEffect, useState } from "react";
import { IMAGE_TYPES } from "@/data/types";
import { around, cut, dirOf } from "@/lib/text";
import { THEME_PICTURES } from "@/lib/themes";
import { askSignOut, openGate } from "@/state/account";
import { pickLang, useWords } from "@/state/lang";
import { closeSheet, showSift } from "@/state/nav";
import { nameOf } from "@/state/sharing";
import { displayName, folderName, setState, type Sheet, type State, useApp } from "@/state/store";
import { pickTheme } from "@/state/theme";
import { type Lang, LANGS } from "@/words";
import { Key } from "../buttons";
import { Icon } from "../icon";
import { Face, initialOf, Pic } from "../photos";
import { RiseCard } from "../rise-card";
import { FolderBody } from "./folder-body";
import { HomeCard, HomeRow, useHomeCard } from "./home-card";
import { Peeps } from "./peeps";
import { ThemePicture } from "./theme-picture";
import { useProfile } from "./use-profile";
import { Code, Goodbye, Settings } from "./settings";
import { ClosingCard, JoinCard, LinkCard, People, PersonCard, thePerson, useClosingCard } from "./sharing";
import { useSearch } from "./use-search";

/** The one card for everything: the menu, every question, folders, search and the profile. */
export function Cards() {
  const sheet = useApp((s) => s.sheet);
  const filing = useApp((s) => s.filing);
  const question = useApp((s) => s.ask?.title ?? "");
  const folder = useApp((s) => folderName(s.folders, s.about) ?? "");
  const person = useApp(thePerson);
  const invite = useApp((s) => s.invite);
  const [holds, setHolds] = useState(sheet);
  if (sheet && sheet !== holds) setHolds(sheet);
  useFirstChoice();
  useHomeCard(quiet);
  useClosingCard(quiet);

  const t = useWords();
  const labels: Record<Sheet, string> = {
    menu: t.header.menu,
    hint: t.header.menu,
    looks: t.menu.pickTheme,
    search: t.search.title,
    profile: t.profile.title,
    folder: filing ? t.folder.pick : t.folder.title,
    confirm: question,
    home: t.home.label,
    settings: t.settings.title,
    code: t.settings.lock,
    goodbye: t.goodbye.title,
    link: t.link.title,
    people: t.people.open(folder),
    person: person ? t.people.profileOf(nameOf(person)) : "",
    join: t.join.title(invite?.by || t.people.someone),
    closing: t.people.closingTitle(folder),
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
    case "settings":
      return <Settings />;
    case "code":
      return <Code />;
    case "goodbye":
      return <Goodbye />;
    case "link":
      return <LinkCard />;
    case "people":
      return <People />;
    case "person":
      return <PersonCard />;
    case "join":
      return <JoinCard />;
    case "closing":
      return <ClosingCard />;
  }
}

function Head({ title }: { title: string }) {
  const { close } = useWords();
  return (
    <div className="riseHead">
      <h2>{title}</h2>
      <Key label={close} icon="x" size={22} onClick={closeSheet} />
    </div>
  );
}

const openProfile = () => setState({ sheet: "profile" });

/** Each language by its own name, so whoever ended up in the wrong one finds the way out. */
function Languages() {
  const lang = useApp((s) => s.lang);
  const t = useWords().menu;
  return (
    <div className="langs">
      <span>{t.language}</span>
      <span role="group" aria-label={t.language}>
        {(Object.keys(LANGS) as Lang[]).map((each) => (
          <button key={each} type="button" lang={each} aria-pressed={each === lang} onClick={() => pickLang(each)}>
            {LANGS[each].name}
          </button>
        ))}
      </span>
    </div>
  );
}

/** No write, timeline or month in here: the tabs are always on the screen. */
function Menu({ hint }: { hint: boolean }) {
  const signed = useApp((s) => s.account !== null);
  const name = useApp(displayName);
  const theme = useApp((s) => s.theme);
  const favorites = useApp((s) => s.dumps.reduce((count, dump) => count + (dump.fav ? 1 : 0), 0));
  const folders = useApp((s) => s.folders.length);
  const loved = useApp((s) => s.view === "timeline" && s.sift === "fav");
  const { num, themes, header, menu: t, timeline, gate } = useWords();
  return (
    <>
      <div className="riseHead">
        <button
          type="button"
          className="riseMe"
          onClick={signed ? openProfile : openGate}
          aria-label={signed ? header.profile : undefined}
        >
          <span className="riseFace" aria-hidden="true">
            <Face />
          </span>
          <span className="riseName">{signed ? name : gate.signUp}</span>
        </button>
        <Key label={t.close} icon="x" size={22} onClick={closeSheet} />
      </div>
      <div>
        <p className="themeLine">
          <span>{t.theme}</span>
          <span className="riseSoft">{themes[theme]}</span>
        </p>
        <div className="themeDots" role="group" aria-label={t.theme}>
          {THEME_PICTURES.map((picture) => (
            <button
              key={picture.name}
              type="button"
              aria-label={themes[picture.name]}
              title={themes[picture.name]}
              aria-pressed={theme === picture.name}
              onClick={() => pickTheme(picture.name)}
            >
              <ThemePicture picture={picture} />
            </button>
          ))}
        </div>
        {hint ? <p className="themeHint">{t.themeHint}</p> : null}
      </div>
      <Languages />
      <div className="riseRows">
        <button type="button" className="riseRow" onClick={() => (loved ? closeSheet() : showSift("fav"))}>
          <Icon name="heart" size={22} line />
          <span>{timeline.favorites}</span>
          <b>{favorites ? num(favorites) : ""}</b>
        </button>
        <button type="button" className="riseRow" onClick={() => setState({ sheet: "folder", filing: null })}>
          <Icon name="folder" size={22} line />
          <span>{t.folders}</span>
          <b>{folders ? num(folders) : ""}</b>
        </button>
        {signed ? (
          <button type="button" className="riseRow" onClick={() => setState({ sheet: "settings" })}>
            <Icon name="sliders" size={22} line />
            <span>{t.settings}</span>
          </button>
        ) : null}
        <HomeRow />
        {signed ? (
          <button type="button" className="riseRow" onClick={askSignOut}>
            <Icon name="exit" size={22} line />
            <span>{t.signOut}</span>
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
  const { close, themes, menu: t } = useWords();
  return (
    <>
      <div className="riseHead">
        <h2>{t.pickTheme}</h2>
        {picking ? (
          <button type="button" className="riseGo" onClick={closeSheet}>
            {t.keepTheme}
          </button>
        ) : (
          <Key label={close} icon="x" size={22} onClick={closeSheet} />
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
            {themes[picture.name]}
          </button>
        ))}
      </div>
    </>
  );
}

/** Nobody is in the middle of anything. */
const quiet = (s: State): boolean =>
  s.phase === "idle" &&
  !(s.locked || s.gate || s.sheet || s.pop || s.edit || s.text || s.draft.length) &&
  s.photo === null;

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
/** Until it can be read, a question takes no yes: it glides in under the finger that just pressed a bin. */
const READ = 600;

function Confirm() {
  const question = useApp((s) => s.ask);
  const t = useWords();
  const [read, setRead] = useState<typeof question>(null);
  useEffect(() => {
    const timer = setTimeout(() => setRead(question), READ);
    return () => clearTimeout(timer);
  }, [question]);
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
              {t.dates.short(dump.date)}
              {count ? ` · ${t.photos(count)}` : ""}
            </span>
            <b dir={dirOf(dump.body)}>{cut(dump.body, 90)}</b>
          </p>
        </div>
      ) : null}
      <p className="riseSoft">{question.body}</p>
      <div className="riseTwo">
        <button type="button" className="riseGo quiet" onClick={closeSheet}>
          {question.no ?? t.ask.keep}
        </button>
        <button type="button" className="riseGo red" disabled={read !== question} onClick={question.yes}>
          <Icon name={icon} size={20} />
          {question.label}
        </button>
      </div>
    </>
  );
}

function Folders() {
  const filing = useApp((s) => s.filing);
  const t = useWords().folder;
  return (
    <>
      <Head title={filing ? t.pick : t.title} />
      <FolderBody />
    </>
  );
}

/** The tap gives the box its focus, but the keyboard waits until rise-card.tsx has the card almost up. */
const holdKeyboard = (box: HTMLInputElement | null) => box?.setAttribute("inputmode", "none");

function Search() {
  const { query, words, short, count, hits, open } = useSearch();
  const { close, dates, dumps, search: t } = useWords();
  return (
    <>
      <div className="riseHead">
        <label className="riseField">
          <Icon name="search" size={20} />
          <input
            data-first
            ref={holdKeyboard}
            type="text"
            enterKeyHint="search"
            placeholder={t.hint}
            aria-label={t.label}
            dir={dirOf(query)}
            value={query}
            onChange={(event) => setState({ query: event.target.value })}
          />
        </label>
        <Key label={close} icon="x" size={22} onClick={closeSheet} />
      </div>
      <p className="riseSoft" role="status">
        {short ? t.short : count ? dumps(count) : t.none}
      </p>
      <div className="riseRows riseList" data-list>
        {hits.map((dump) => {
          const [before, found, after] = around(dump.body, words, 130);
          return (
            <button key={dump.id} type="button" className="foundRow" onClick={() => open(dump.id)}>
              <span className="riseSoft">{dates.short(dump.date)}</span>
              <span dir={dirOf(dump.body)}>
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
  const t = useWords().profile;
  return (
    <>
      <Head title={t.title} />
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
          {t.usePhoto}
          <input
            type="file"
            accept={IMAGE_TYPES.join(",")}
            aria-label={t.changePhoto}
            disabled={busy}
            onChange={form.pick}
          />
        </label>
        {photo ? <Key label={t.removePhoto} icon="trash" disabled={busy} onClick={form.removePhoto} /> : null}
      </div>
      <Peeps chosen={form.peep} choose={form.pickPeep} busy={busy} />
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void form.save();
        }}
      >
        <label className="riseField">
          <span className="riseSoft">{t.name}</span>
          <input
            type="text"
            autoComplete="nickname"
            maxLength={60}
            dir={dirOf(name)}
            value={name}
            onChange={(event) => form.setName(event.target.value)}
          />
        </label>
        <p className="riseSoft" role={form.trouble ? "alert" : undefined}>
          {form.trouble || t.signedInAs(form.email)}
        </p>
        <button type="submit" className="riseGo" disabled={busy}>
          {busy ? t.saving : t.save}
        </button>
      </form>
    </>
  );
}
