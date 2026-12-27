import { type FormEvent, useState } from "react";
import { cut, dirOf } from "@/lib/text";
import { MIN_PASSWORD, weakness } from "@/lib/password";
import { THEMES } from "@/lib/themes";
import { closeGate, enterWith, enterWithGoogle, enterWithNewPassword, sendReset } from "@/state/account";
import { useWords } from "@/state/lang";
import { displayName, setState, useApp } from "@/state/store";
import { Key } from "./buttons";
import { GoogleLogo } from "./google-logo";
import { Face } from "./photos";
import { useDialog } from "./sheets/dialog";

/** The sign-up page: one small column in the light. Always in the default theme, whatever is behind it. */
type Mode = "up" | "in" | "new";

export function Gate({ mode }: { mode: Mode }) {
  const ref = useDialog<HTMLElement>();
  const { theatre, day } = THEMES[useApp((s) => s.theme)];
  const gone = useApp((s) => s.gone);
  const hello = useApp((s) => s.hello !== null);
  const writing = useApp((s) => s.text.trim() !== "" || s.draft.length > 0);
  const { close, gate: t } = useWords();
  return (
    <section
      ref={ref}
      tabIndex={-1}
      className={`gate o skLight${day ? " day" : ""}${hello ? " hi" : ""}${gone ? " gone" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-label={mode === "up" ? t.signUp : mode === "in" ? t.signIn : t.newPassword}
    >
      {theatre ? null : (
        <div className="gateRoom" aria-hidden="true">
          <div className="lavaBackdrop" />
          <div className="texture" />
          <div className="theaterMask" data-mask="1" />
          <div className="grain" />
        </div>
      )}
      <Key label={writing ? t.back : close} icon="x" size={22} className="gateX" onClick={closeGate} />
      <div className="gateIn">
        <Form mode={mode} />
      </div>
      {hello ? <Hello /> : null}
    </section>
  );
}

/** One line of the dump that is waiting, so they can see it is still there. */
function WaitingDump() {
  const text = useApp((s) => s.text.trim());
  const count = useApp((s) => s.draft.length);
  const { photos } = useWords();
  return (
    <p className="gateDump" dir={dirOf(text)}>
      {text ? cut(text, 90) : photos(count)}
    </p>
  );
}

function Form({ mode }: { mode: Mode }) {
  const up = mode === "up";
  const renew = mode === "new";
  const { gate: t, trouble: troubles } = useWords();
  const owe = useApp((s) => s.owe);
  const waitingDump = useApp((s) => s.owe && (s.text.trim() !== "" || s.draft.length > 0));
  const greeted = useApp((s) => s.hello !== null);
  const done = useApp((s) => s.hello !== null || s.gone);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [peek, setPeek] = useState(false);
  const [waiting, setWaiting] = useState<"google" | "email" | "reset" | null>(null);
  const before = useApp((s) => s.gateTrouble);
  const coming = useApp((s) => s.coming);
  const [trouble, setTrouble] = useState("");
  const [good, setGood] = useState("");
  const busy = waiting !== null || done || coming;
  const word = trouble || good || (before && !coming ? troubles[before] : "");

  /** One thing at a time: while it runs, every button is off. */
  async function run(what: "google" | "email" | "reset", work: () => Promise<string | null>, after?: () => void) {
    if (busy) return;
    setWaiting(what);
    setTrouble("");
    setGood("");
    setState({ gateTrouble: null });
    const problem = await work();
    setWaiting(null);
    if (problem) setTrouble(problem);
    else after?.();
  }

  const looksLikeEmail = /^\S+@\S+\.\S+$/.test(email.trim());

  function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setGood("");
    if (mode !== "new") {
      if (!email.trim()) return setTrouble(t.noEmail);
      if (!looksLikeEmail) return setTrouble(troubles["bad-email"]);
    }
    if (!password) return setTrouble(t.noPassword);
    const weak = mode === "in" ? null : weakness(password, email);
    if (weak) return setTrouble(troubles[weak]);
    void run("email", () => (mode === "new" ? enterWithNewPassword(password) : enterWith(mode, email, password)));
  }

  function reset() {
    if (!looksLikeEmail) return setTrouble(t.emailFirst);
    void run(
      "reset",
      () => sendReset(email),
      () => setGood(t.sent),
    );
  }

  return (
    <form className="gateForm" data-anchor={greeted ? undefined : "2"} onSubmit={submit} noValidate>
      <h1>{up ? t.signUp : renew ? t.newPassword : t.signIn}</h1>
      {waitingDump ? <WaitingDump /> : null}
      <p className="gateSub">{owe ? t.saves : up ? t.why : renew ? t.newPasswordWhy : t.welcome}</p>
      {renew ? null : (
        <>
          <button
            type="button"
            className="gBtn"
            disabled={busy}
            aria-busy={waiting === "google" || coming}
            onClick={() => void run("google", enterWithGoogle)}
          >
            <GoogleLogo />
            <span>{t.google}</span>
          </button>
          <div className="gateOr">{t.or}</div>
          <span className="fieldIn">
            <input
              type="email"
              name="email"
              autoComplete="email"
              placeholder={t.email}
              aria-label={t.emailLabel}
              dir="ltr"
              value={email}
              readOnly={busy}
              onChange={(event) => setEmail(event.target.value)}
            />
          </span>
        </>
      )}
      <span className="fieldIn">
        <input
          type={peek ? "text" : "password"}
          name="password"
          autoComplete={mode === "in" ? "current-password" : "new-password"}
          placeholder={t.password}
          aria-label={mode === "in" ? t.passwordLabel : t.newPasswordLabel(MIN_PASSWORD)}
          dir="ltr"
          value={password}
          readOnly={busy}
          onChange={(event) => setPassword(event.target.value)}
        />
        <Key
          label={peek ? t.hidePassword : t.showPassword}
          icon={peek ? "eyeoff" : "eye"}
          size={19}
          onClick={() => setPeek(!peek)}
        />
      </span>
      {word ? (
        <p className="gateWord" role={good ? "status" : "alert"}>
          {word}
        </p>
      ) : mode === "in" ? null : (
        <p className="gateHint">{t.passwordHint(MIN_PASSWORD)}</p>
      )}
      <button type="submit" className="gateGo" disabled={busy} aria-busy={waiting === "email"}>
        {waiting === "email" || coming ? t.wait : up ? t.create : renew ? t.saveIt : t.signIn}
      </button>
      {renew ? null : (
        <p className="gateSwap">
          {up ? t.known : t.fresh}{" "}
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setTrouble("");
              setGood("");
              setState({ gate: up ? "in" : "up", gateTrouble: null });
            }}
          >
            {up ? t.signIn : t.signUp}
          </button>
        </p>
      )}
      {mode !== "in" ? null : (
        <p className="gateSwap">
          <button type="button" disabled={busy} onClick={reset}>
            {t.forgot}
          </button>
        </p>
      )}
    </form>
  );
}

/** What a greeting has room for. */
const firstName = (name: string): string => name.split(/\s+/)[0].slice(0, 24);

function Hello() {
  const isNew = useApp((s) => s.hello?.isNew ?? false);
  const name = useApp(displayName);
  const owe = useApp((s) => s.owe);
  const some = useApp((s) => s.dumps.length > 0);
  const t = useWords().gate;
  return (
    <div className="hello" role="status">
      <div className="helloIn" data-anchor="2">
        <span className="helloFace">
          <Face />
        </span>
        <p className="script helloName">{(isNew ? t.hey : t.welcomeBack)(firstName(name))}</p>
        <p className="helloSub">{owe ? t.saving : some || !isNew ? t.opening : t.yours}</p>
      </div>
    </div>
  );
}
