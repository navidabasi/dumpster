import { useEffect, useRef, useState } from "react";
import { type Folder, isMine, type Person } from "@/data/types";
import { isoDay } from "@/lib/dates";
import { cut, dirOf } from "@/lib/text";
import { canRing, ring } from "@/state/bell";
import { useWords } from "@/state/lang";
import { closeSheet, showDump, showSift } from "@/state/nav";
import {
  askLeave,
  askStopSharing,
  askTakeOut,
  hoursLeft,
  join,
  keepSharing,
  linkTo,
  makeInvite,
  markTold,
  mustTell,
  nameOf,
  showPeople,
  showPerson,
  turnLink,
} from "@/state/sharing";
import { getState, newestFirst, setState, type State, useApp, writerOf } from "@/state/store";
import { Key } from "../buttons";
import { Icon } from "../icon";
import { Face } from "../photos";

function Head({ title }: { title: string }) {
  const { close } = useWords();
  return (
    <div className="riseHead">
      <h2>{title}</h2>
      <Key label={close} icon="x" size={22} onClick={closeSheet} />
    </div>
  );
}

/**
 * An address and the two ways to take it along. It is shown first and copied after: an iPhone only copies right
 * after a tap, and by the time the server has made one that tap is long gone.
 */
function Address({ link, title }: { link: string; title: string }) {
  const box = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState(false);
  const t = useWords().link;
  async function copy() {
    box.current?.select();
    try {
      await navigator.clipboard.writeText(link);
    } catch {
      document.execCommand("copy"); // older browsers, and pages without https
    }
    setCopied(true);
  }
  const canSend = "share" in navigator;
  return (
    <>
      <input
        ref={box}
        className="address"
        readOnly
        dir="ltr"
        aria-label={t.address}
        value={link}
        onFocus={(event) => event.target.select()}
      />
      <div className={canSend ? "riseTwo" : "riseOne"}>
        <button type="button" className={canSend ? "riseGo quiet" : "riseGo"} onClick={() => void copy()}>
          <Icon name={copied ? "check" : "link"} size={20} line />
          <span role="status">{copied ? t.copied : t.copy}</span>
        </button>
        {canSend ? (
          <button
            type="button"
            className="riseGo"
            // they may close it without sending anything
            onClick={() => void navigator.share({ title, url: link }).catch(() => {})}
          >
            <Icon name="share" size={20} />
            {t.send}
          </button>
        ) : null}
      </div>
    </>
  );
}

/** Turns the link to one dump on and off. */
export function LinkCard() {
  const dump = useApp((s) => s.dumps.find(({ id }) => id === s.about));
  const [busy, setBusy] = useState(false);
  const [word, setWord] = useState("");
  const { link: t, dates, gate } = useWords();
  if (!dump) return null;
  const { link } = dump;
  async function turn(on: boolean) {
    if (busy) return;
    setBusy(true);
    setWord((await turnLink(dump!, on)) ?? "");
    setBusy(false);
  }
  return (
    <>
      <Head title={link ? t.on : t.title} />
      <p className="riseSoft">{link ? t.since(dates.short(isoDay(new Date(link.since)))) : t.about}</p>
      {link ? (
        <>
          <Address link={linkTo(link.code)} title="dumpster" />
          <div className="riseRows">
            <a className="riseRow" href={linkTo(link.code)} target="_blank" rel="noreferrer">
              <Icon name="eye" size={22} />
              <span>{t.see}</span>
            </a>
            <button type="button" className="riseRow" disabled={busy} onClick={() => void turn(false)}>
              <Icon name="x" size={22} />
              <span>{t.off}</span>
            </button>
          </div>
        </>
      ) : (
        <button type="button" className="riseGo" disabled={busy} onClick={() => void turn(true)}>
          <Icon name="link" size={20} line />
          {busy ? gate.wait : t.make}
        </button>
      )}
      {word ? (
        <p className="riseSoft redWord" role="alert">
          {word}
        </p>
      ) : null}
    </>
  );
}

const theFolder = (s: State): Folder | undefined => s.folders.find(({ id }) => id === s.about);

export const thePerson = (s: State): Person | undefined => writerOf(s, { by: s.whose ?? undefined, folderId: s.about });

/** What someone wrote in a folder. Their own dumps when they are the one looking. */
const wroteIn = (
  { account, dumps, theirs }: Pick<State, "account" | "dumps" | "theirs">,
  folder: string,
  uid: string,
) =>
  (uid === account?.uid ? dumps : theirs.filter((dump) => dump.by === uid)).filter((dump) => dump.folderId === folder);

/** Whether this phone would hear that a folder closes, and a way to have it so. */
function TellMe() {
  const off = useApp((s) => s.bell === null);
  const [can] = useState(() => canRing() === "yes");
  const [word, setWord] = useState("");
  const t = useWords().people;
  if (!can || !off) return null;
  return (
    <>
      <button type="button" className="riseRow" onClick={() => void ring(null).then((why) => setWord(why ?? ""))}>
        <Icon name="bell" size={22} line />
        <span>{t.tellMe}</span>
      </button>
      {word ? (
        <p className="riseSoft rowWord" role="alert">
          {word}
        </p>
      ) : null}
    </>
  );
}

/** Who is in a folder, and everything that can be done about that. */
export function People() {
  const folder = useApp(theFolder);
  const me = useApp((s) => s.account?.uid);
  const account = useApp((s) => s.account);
  const own = useApp((s) => s.dumps);
  const theirs = useApp((s) => s.theirs);
  const profile = useApp((s) => s.profile);
  const [busy, setBusy] = useState(false);
  const [invite, setInvite] = useState("");
  const [word, setWord] = useState("");
  const { people: t, gate, dumps } = useWords();
  if (!folder || !me) return null;

  const mine = isMine(folder);
  const { closes } = folder;
  const alone: Person[] = [{ uid: me, name: profile?.displayName ?? null, avatarPath: profile?.avatarPath ?? null }];
  const people = folder.people ?? alone;
  const countOf = (uid: string) => wroteIn({ account, dumps: own, theirs }, folder.id, uid).length;

  async function make() {
    if (busy) return;
    setBusy(true);
    setInvite("");
    const { link = "", trouble = "" } = await makeInvite(folder!);
    setInvite(link);
    setWord(trouble);
    setBusy(false);
  }

  return (
    <>
      <Head title={folder.name} />
      {closes ? (
        <p className="riseNote">{t.closing(t.hours(hoursLeft(closes)))}</p>
      ) : (
        <p className="riseSoft">{folder.people ? t.everyone : t.alone}</p>
      )}
      <ul className="riseRows riseList whoList" data-list>
        {people.map((person, k) => (
          <li key={person.uid} className="whoRow">
            <button
              type="button"
              className="whoIs"
              disabled={!folder.people}
              onClick={() => showPerson(folder.id, person.uid)}
            >
              <span className="riseFace" aria-hidden="true">
                <Face person={person} />
              </span>
              <span>
                <b>{person.uid === me ? t.you(nameOf(person)) : nameOf(person)}</b>
                <small>
                  {countOf(person.uid) ? dumps(countOf(person.uid)) : t.nothing}
                  {k === 0 && folder.people ? ` · ${t.made}` : ""}
                </small>
              </span>
            </button>
            {mine && person.uid !== me && !closes ? (
              <Key label={t.takeOut(nameOf(person))} icon="x" size={19} onClick={() => askTakeOut(folder, person)} />
            ) : null}
          </li>
        ))}
      </ul>
      {mine && !closes ? (
        <>
          {invite ? <Address link={invite} title={folder.name} /> : null}
          <button
            type="button"
            className={invite ? "riseGo quiet" : "riseGo"}
            disabled={busy}
            onClick={() => void make()}
          >
            <Icon name="plus" size={20} />
            {busy ? gate.wait : invite ? t.again : t.invite}
          </button>
          <p className="riseSoft">{t.inviteNote}</p>
        </>
      ) : null}
      {word ? (
        <p className="riseSoft redWord" role="alert">
          {word}
        </p>
      ) : null}
      {mine && closes ? (
        <button type="button" className="riseGo" onClick={() => keepSharing(folder)}>
          {t.keepSharing}
        </button>
      ) : null}
      {folder.people && !(mine && closes) ? (
        <div className="riseRows">
          {mine ? null : <TellMe />}
          <button type="button" className="riseRow" onClick={() => (mine ? askStopSharing : askLeave)(folder)}>
            <Icon name="exit" size={22} line />
            <span>{mine ? t.stop : t.leave}</span>
          </button>
        </div>
      ) : null}
    </>
  );
}

/** One of the people in a folder: their face and name, and what they wrote in it. */
export function PersonCard() {
  const folder = useApp(theFolder);
  const person = useApp(thePerson);
  const account = useApp((s) => s.account);
  const own = useApp((s) => s.dumps);
  const theirs = useApp((s) => s.theirs);
  const { dates, dumps, people: t, photos } = useWords();
  if (!folder || !person) return null;
  const me = person.uid === account?.uid;
  const wrote = wroteIn({ account, dumps: own, theirs }, folder.id, person.uid).sort(newestFirst);
  return (
    <>
      <Head title={me ? t.you(nameOf(person)) : nameOf(person)} />
      <div className="faceRow">
        <span className="riseFace" aria-hidden="true">
          <Face person={person} />
        </span>
        <p className="riseSoft">
          {wrote.length ? t.wrote(dumps(wrote.length), folder.name) : t.nothing}
          {folder.people?.[0] === person ? (
            <>
              <br />
              {t.made}
            </>
          ) : null}
        </p>
      </div>
      {wrote.length ? (
        <div className="riseRows riseList" data-list>
          {wrote.map((dump) => (
            <button
              key={dump.id}
              type="button"
              className="foundRow"
              onClick={() => {
                showDump(dump.id, folder.id);
                closeSheet();
              }}
            >
              <span className="riseSoft">{dates.short(dump.date)}</span>
              <span dir={dirOf(dump.body)}>{cut(dump.body, 130) || photos(dump.photos.length)}</span>
            </button>
          ))}
        </div>
      ) : null}
      <div className="riseRows">
        {me ? (
          <button type="button" className="riseRow" onClick={() => setState({ sheet: "profile" })}>
            <Icon name="pen" size={22} line />
            <span>{t.changeMe}</span>
          </button>
        ) : null}
        <button type="button" className="riseRow" onClick={() => showPeople(folder)}>
          <Icon name="people" size={22} line />
          <span>{t.all(folder.name)}</span>
        </button>
      </div>
    </>
  );
}

/** Someone asks them into a folder. */
export function JoinCard() {
  const invite = useApp((s) => s.invite);
  const { join: t, people } = useWords();
  if (!invite) return null;
  return (
    <>
      <h2>{t.title(invite.by || people.someone)}</h2>
      <p className="riseSoft">{t.about(invite.folder)}</p>
      <div className="riseTwo">
        <button type="button" className="riseGo quiet" onClick={closeSheet}>
          {t.no}
        </button>
        <button type="button" className="riseGo" onClick={() => void join(invite.code)}>
          {t.yes}
        </button>
      </div>
    </>
  );
}

/** A folder of somebody else is about to close: time to keep a copy of what they want. */
export function ClosingCard() {
  const folder = useApp(theFolder);
  const { people: t } = useWords();
  if (!folder?.closes) return null;
  return (
    <>
      <h2>{t.closingTitle(folder.name)}</h2>
      <p className="riseSoft">{t.closingBody(t.hours(hoursLeft(folder.closes)))}</p>
      <div className="riseTwo">
        <button type="button" className="riseGo quiet" onClick={closeSheet}>
          {t.gotIt}
        </button>
        <button
          type="button"
          className="riseGo"
          onClick={() => {
            const { sift, view } = getState();
            if (sift === folder.id && view === "timeline") closeSheet();
            else showSift(folder.id);
          }}
        >
          {t.openFolder}
        </button>
      </div>
    </>
  );
}

/** Tells them once on each device, as soon as they are not in the middle of something. */
export function useClosingCard(quiet: (s: State) => boolean): void {
  const closing = useApp((s) => (quiet(s) ? s.folders.find(mustTell) : undefined));
  useEffect(() => {
    if (!closing) return;
    const timer = setTimeout(() => {
      markTold(closing);
      setState({ sheet: "closing", about: closing.id });
    }, 900);
    return () => clearTimeout(timer);
  }, [closing]);
}
