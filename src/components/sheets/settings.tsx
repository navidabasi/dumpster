import { type FormEvent, type ReactNode, useCallback, useEffect, useState } from "react";
import type { IconName } from "@/lib/icons";
import { type Bio, bioHere, canLock, isEasy } from "@/lib/lock";
import { deleteAccount, enterWithGoogle } from "@/state/account";
import { canRing, ring } from "@/state/bell";
import { useWords } from "@/state/lang";
import { addBio, dropBio, lockWith, removeLock } from "@/state/lock";
import { closeSheet } from "@/state/nav";
import { setState, useApp } from "@/state/store";
import { fits } from "@/lib/lock";
import { Key } from "../buttons";
import { CodePad } from "../code-pad";
import { GoogleLogo } from "../google-logo";
import { Icon } from "../icon";

/** Face ID, Touch ID or whatever this device has; null until we know, and when it has nothing. */
export function useBio(): Bio | null {
  const [bio, setBio] = useState<Bio | null>(null);
  useEffect(() => void bioHere().then(setBio), []);
  return bio;
}

type SwitchProps = { icon: IconName; on: boolean; busy?: boolean; flip: () => void; children: string };

function Switch({ icon, on, busy, flip, children }: SwitchProps) {
  return (
    <button type="button" className="riseRow" role="switch" aria-checked={on} aria-busy={busy} onClick={flip}>
      <Icon name={icon} size={22} line />
      <span>{children}</span>
      <i className="switch" />
    </button>
  );
}

const openSettings = () => setState({ sheet: "settings" });
const EVENING = "21:00";

export function Settings() {
  const lock = useApp((s) => s.lock);
  const bell = useApp((s) => s.bell);
  const bio = useBio();
  const [ringing] = useState(canRing);
  const [busy, setBusy] = useState<"bio" | "bell" | null>(null);
  const [word, setWord] = useState<ReactNode>("");
  const { close, settings: t, lock: words } = useWords();
  const at = bell?.at ?? null;

  /** One thing at a time, and what went wrong under the rows. */
  async function run(what: "bio" | "bell", work: () => Promise<string | null>) {
    if (busy) return;
    setBusy(what);
    setWord("");
    setWord((await work()) ?? "");
    setBusy(null);
  }
  const flipBio = () =>
    lock?.bio ? dropBio() : void run("bio", async () => ((await addBio()) ? null : words.bioFailed));
  const flipBell = () => {
    if (ringing === "home")
      return setWord(
        <button type="button" onClick={() => setState({ sheet: "home" })}>
          {t.homeFirst}
        </button>,
      );
    void run("bell", () => ring(at ? null : EVENING));
  };

  return (
    <>
      <div className="riseHead">
        <h2>{t.title}</h2>
        <Key label={close} icon="x" size={22} onClick={closeSheet} />
      </div>
      <div className="riseRows">
        {canLock() ? (
          <Switch icon="lock" on={lock !== null} flip={() => setState({ sheet: "code" })}>
            {t.lock}
          </Switch>
        ) : null}
        {lock && bio ? (
          <Switch icon="face" on={lock.bio} busy={busy === "bio"} flip={flipBio}>
            {t.bio(t.bioNames[bio])}
          </Switch>
        ) : null}
        {ringing === "no" ? null : (
          <Switch icon="bell" on={at !== null} busy={busy === "bell"} flip={flipBell}>
            {t.remind}
          </Switch>
        )}
        {at ? (
          <label className="riseRow timeRow">
            <span>{t.at}</span>
            <input
              type="time"
              defaultValue={at}
              onChange={(event) => {
                const { value } = event.target;
                if (value) void run("bell", () => ring(value));
              }}
            />
          </label>
        ) : null}
      </div>
      {word ? (
        <p className="riseSoft" role="alert">
          {word}
        </p>
      ) : null}
      <div className="riseRows">
        <button type="button" className="riseRow redRow" onClick={() => setState({ sheet: "goodbye" })}>
          <Icon name="trash" size={22} />
          <span>{t.delete}</span>
        </button>
      </div>
    </>
  );
}

/** Puts a code on dumpster, or takes it off. */
export function Code() {
  // stays the same card while it does its work
  const [had] = useState(useApp((s) => s.lock !== null));
  const [first, setFirst] = useState("");
  const [asking, setAsking] = useState(false);
  const bio = useBio();
  const { close, settings, lock: t } = useWords();

  const enter = useCallback(
    async (code: string): Promise<string | null> => {
      if (had) {
        if (!(await fits(code))) return t.wrong;
        removeLock();
        openSettings();
        return null;
      }
      if (!first) {
        if (isEasy(code)) return t.easy;
        setFirst(code);
        return null;
      }
      if (code !== first) {
        setFirst("");
        return t.differ;
      }
      if (!(await lockWith(code))) return t.differ;
      if (bio) setAsking(true);
      else openSettings();
      return null;
    },
    [had, first, bio, t],
  );

  if (asking && bio) {
    const yes = async () => {
      await addBio();
      openSettings();
    };
    return (
      <>
        <h2>{t.bioTitle(settings.bioNames[bio])}</h2>
        <p className="riseSoft">{t.bioBody}</p>
        <div className="riseTwo">
          <button type="button" className="riseGo quiet" onClick={openSettings}>
            {t.bioNo}
          </button>
          <button type="button" className="riseGo" onClick={() => void yes()}>
            <Icon name="face" size={20} line />
            {t.bioYes}
          </button>
        </div>
      </>
    );
  }
  return (
    <>
      <div className="riseHead">
        <h2>{had ? t.off : first ? t.again : t.choose}</h2>
        <Key label={close} icon="x" size={22} onClick={closeSheet} />
      </div>
      <p className="riseSoft">{had ? t.offBody : first ? t.againBody : t.chooseBody}</p>
      <CodePad enter={enter} />
    </>
  );
}

/** The last question. The password first: whoever has the phone in hand is not always whose it is. */
export function Goodbye() {
  const byPassword = useApp((s) => s.account?.password ?? true);
  const sharing = useApp((s) => s.folders.some((folder) => folder.people));
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [word, setWord] = useState("");
  const { goodbye: t, gate, ask } = useWords();

  async function run(work: () => Promise<string | null>) {
    if (busy) return;
    setBusy(true);
    setWord("");
    setWord((await work()) ?? "");
    setBusy(false);
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (byPassword && !password) return setWord(gate.noPassword);
    void run(() => deleteAccount(password));
  }

  return (
    <form onSubmit={submit} noValidate>
      <h2>{t.title}</h2>
      <p className="riseSoft">{t.about}</p>
      {sharing ? <p className="riseSoft">{t.shared}</p> : null}
      {byPassword ? (
        <label className="riseField">
          <input
            type="password"
            name="password"
            autoComplete="current-password"
            placeholder={t.password}
            aria-label={t.password}
            dir="ltr"
            value={password}
            readOnly={busy}
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>
      ) : (
        <>
          <p className="riseSoft">{t.google}</p>
          <button type="button" className="riseGo quiet" disabled={busy} onClick={() => void run(enterWithGoogle)}>
            <GoogleLogo />
            {gate.google}
          </button>
        </>
      )}
      {word ? (
        <p className="riseSoft redWord" role="alert">
          {word}
        </p>
      ) : null}
      <div className="riseTwo">
        <button type="button" className="riseGo quiet" onClick={openSettings}>
          {ask.keep}
        </button>
        <button type="submit" className="riseGo red" disabled={busy}>
          {busy ? t.busy : t.yes}
        </button>
      </div>
    </form>
  );
}
