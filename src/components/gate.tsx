import { type FormEvent, useState } from "react";
import { MIN_PASSWORD } from "@/data/types";
import { cut, plural } from "@/lib/text";
import { THEMES } from "@/lib/themes";
import { closeGate, enter, sendReset } from "@/state/account";
import { displayName, setState, useApp } from "@/state/store";
import { Key } from "./buttons";
import { GoogleLogo } from "./google-logo";
import { Face } from "./photos";
import { useDialog } from "./sheets/dialog";

/** The sign-up page: one small column in the light. Always in the default theme, whatever is behind it. */
export function Gate({ mode }: { mode: "up" | "in" }) {
  const ref = useDialog<HTMLElement>();
  const { theatre, day } = THEMES[useApp((s) => s.theme)];
  const gone = useApp((s) => s.gone);
  const hello = useApp((s) => s.hello !== null);
  const writing = useApp((s) => s.text.trim() !== "" || s.draft.length > 0);
  return (
    <section
      ref={ref}
      tabIndex={-1}
      className={`gate o skLight${day ? " day" : ""}${hello ? " hi" : ""}${gone ? " gone" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-label={mode === "up" ? "sign up" : "sign in"}
    >
      {theatre ? null : (
        <div className="gateRoom" aria-hidden="true">
          <div className="lavaBackdrop" />
          <div className="texture" />
          <div className="theaterMask" data-mask="1" />
          <div className="grain" />
        </div>
      )}
      <Key label={writing ? "Back to your dump" : "Close"} icon="x" size={22} className="gateX" onClick={closeGate} />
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
  const photos = useApp((s) => s.draft.length);
  return <p className="gateDump">{text ? cut(text, 90) : plural(photos, "photo")}</p>;
}

function Form({ mode }: { mode: "up" | "in" }) {
  const up = mode === "up";
  const owe = useApp((s) => s.owe);
  const waitingDump = useApp((s) => s.owe && (s.text.trim() !== "" || s.draft.length > 0));
  const greeted = useApp((s) => s.hello !== null);
  const done = useApp((s) => s.hello !== null || s.gone);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [peek, setPeek] = useState(false);
  const [waiting, setWaiting] = useState<"google" | "email" | "reset" | null>(null);
  const [trouble, setTrouble] = useState("");
  const [good, setGood] = useState("");
  const busy = waiting !== null || done;

  /** One thing at a time: while it runs, every button is off. */
  async function run(what: "google" | "email" | "reset", work: () => Promise<string | null>, after?: () => void) {
    if (busy) return;
    setWaiting(what);
    setTrouble("");
    setGood("");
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
    if (!email.trim()) return setTrouble("type your email first.");
    if (!looksLikeEmail) return setTrouble("that email doesn't look right.");
    if (!password) return setTrouble("type a password too.");
    if (up && password.length < MIN_PASSWORD) {
      return setTrouble(`at least ${MIN_PASSWORD} characters for the password.`);
    }
    void run("email", () => enter({ email, password, mode }));
  }

  function reset() {
    if (!looksLikeEmail) return setTrouble("type your email first, then tap that again.");
    void run(
      "reset",
      () => sendReset(email),
      () => setGood("if it has an account, a link is on its way."),
    );
  }

  return (
    <form className="gateForm" data-anchor={greeted ? undefined : "2"} onSubmit={submit} noValidate>
      <h1>{up ? "sign up" : "sign in"}</h1>
      {waitingDump ? <WaitingDump /> : null}
      <p className="gateSub">
        {owe ? "saves by itself once you're in." : up ? "keep your dumps, on every device." : "good to have you back."}
      </p>
      <button
        type="button"
        className="gBtn"
        disabled={busy}
        aria-busy={waiting === "google"}
        onClick={() => void run("google", () => enter("google"))}
      >
        <GoogleLogo />
        <span>Continue with Google</span>
      </button>
      <div className="gateOr">or</div>
      <span className="fieldIn">
        <input
          type="email"
          name="email"
          autoComplete="email"
          placeholder="email"
          aria-label="Email"
          value={email}
          readOnly={busy}
          onChange={(event) => setEmail(event.target.value)}
        />
      </span>
      <span className="fieldIn">
        <input
          type={peek ? "text" : "password"}
          name="password"
          autoComplete={up ? "new-password" : "current-password"}
          placeholder="password"
          aria-label={up ? `Password, at least ${MIN_PASSWORD} characters` : "Password"}
          value={password}
          readOnly={busy}
          onChange={(event) => setPassword(event.target.value)}
        />
        <Key
          label={peek ? "Hide the password" : "Show the password"}
          icon={peek ? "eyeoff" : "eye"}
          size={19}
          onClick={() => setPeek(!peek)}
        />
      </span>
      {trouble || good ? (
        <p className="gateWord" role={trouble ? "alert" : "status"}>
          {trouble || good}
        </p>
      ) : null}
      <button type="submit" className="gateGo" disabled={busy} aria-busy={waiting === "email"}>
        {waiting === "email" ? "one moment..." : up ? "create account" : "sign in"}
      </button>
      <p className="gateSwap">
        {up ? "already have an account?" : "new here?"}{" "}
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setTrouble("");
            setGood("");
            setState({ gate: up ? "in" : "up" });
          }}
        >
          {up ? "sign in" : "sign up"}
        </button>
      </p>
      {up ? null : (
        <p className="gateSwap">
          <button type="button" disabled={busy} onClick={reset}>
            forgot your password?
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
  return (
    <div className="hello" role="status">
      <div className="helloIn" data-anchor="2">
        <span className="helloFace">
          <Face />
        </span>
        <p className="script helloName">
          {isNew ? "hey" : "welcome back"}, {firstName(name)}.
        </p>
        <p className="helloSub">
          {owe ? "saving your dump" : some || !isNew ? "opening your dumps" : "this is yours now"}
        </p>
      </div>
    </div>
  );
}
