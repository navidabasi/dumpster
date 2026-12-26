import { backend } from "@/data";
import type { Entered } from "@/data/backend";
import { connection } from "@/data/config";
import { wordsFor } from "@/data/errors";
import type { Account, AvatarChange, Profile } from "@/data/types";
import { clearDraft, isWaiting, keepDraft, restoreDraft, setWaiting } from "./draft";
import { dumpIt, forgetDumps, receiveDumps, receiveFolders, whenLoaded } from "./dumps";
import { flyHome } from "./motion";
import { ask, go, say } from "./nav";
import { forgetPhotos } from "./photos";
import { calm, rig } from "./rig";
import { getState, setState, subscribe } from "./store";
import { adoptTheme, letChoose, stillPicking } from "./theme";

const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

let stopWatching: () => void = () => {};
/** The sign-up page is talking to the account, and will take it from here once that works. */
let entering = false;

/** Brings back the draft and finds out who is here. Runs once, when the page has loaded. */
export function start(): () => void {
  restoreDraft();
  const stop = subscribe(() => keepDraft(getState()));
  if (connection === "none") {
    setState({ ready: true });
    return stop;
  }
  let on = true;
  backend()
    .then((b) => b.start((account) => on && arrive(account)))
    .catch((error: unknown) => {
      setState({ ready: true });
      say(wordsFor(error));
    });
  return () => {
    on = false;
    stopWatching();
    stop();
  };
}

function arrive(account: Account | null): void {
  const before = getState().account;
  if (before?.uid === account?.uid && getState().ready) return;
  if (before) leave();
  if (!account) {
    setState({ ready: true });
    // they pressed "dump it." and reloaded, or came back later: carry on where they were
    if (isWaiting()) setState({ gate: "up", owe: true });
    return;
  }
  setState({ ready: true, account, loaded: false, picking: stillPicking(account.uid) });
  let first = true;
  void backend().then((b) => {
    if (getState().account?.uid !== account.uid) return;
    stopWatching = b.watch(account, getState().theme, {
      dumps: receiveDumps,
      folders: receiveFolders,
      profile(profile: Profile) {
        setState({ profile });
        if (first && profile.theme) adoptTheme(profile.theme);
        first = false;
      },
      trouble: (error) => say(wordsFor(error)),
    });
  });
  // signed in some other way than through the page that is open, for instance in another tab
  if (!entering && !getState().hello) {
    const waiting = isWaiting();
    setState({ gate: null, owe: false });
    if (waiting) void whenLoaded().then(dumpIt);
  }
}

/** Clears the last account off the screen and out of memory. */
function leave(): void {
  stopWatching();
  stopWatching = () => {};
  forgetDumps();
  forgetPhotos();
  clearDraft();
  go({
    account: null,
    profile: null,
    loaded: false,
    dumps: [],
    folders: [],
    text: "",
    draft: [],
    draftFav: false,
    draftFolder: null,
    picking: false,
    phase: "idle",
    fresh: null,
    view: "write",
    sift: null,
    i: 0,
    pop: null,
    sheet: null,
    ask: null,
    query: "",
    filing: null,
    photo: null,
    from: null,
    selecting: false,
    chosen: {},
    notice: "",
  });
  rig.section = 0;
}

// ---- the sign-up page

export function openGate(): void {
  setState({ gate: "up", gone: false, owe: false, pop: null, sheet: null });
}

export function closeGate(): void {
  setWaiting(false);
  setState({ gone: true });
  // `owe` stays until the page is out of sight, so its words don't change on the way
  setTimeout(() => getState().gone && !getState().hello && setState({ gate: null, gone: false, owe: false }), 360);
}

/** Runs one of the ways in. Resolves with what to tell them if it did not work, or null if it did. */
export async function enter(
  how: { email: string; password: string; mode: "up" | "in" } | "google",
): Promise<string | null> {
  entering = true;
  try {
    const b = await backend();
    const entered =
      how === "google"
        ? await b.google()
        : how.mode === "up"
          ? await b.signUp(how.email, how.password)
          : await b.signIn(how.email, how.password);
    if (entered.isNew) letChoose(entered.account.uid);
    if (getState().gate) void greet(entered);
    return null;
  } catch (error) {
    return wordsFor(error);
  } finally {
    entering = false;
  }
}

export async function sendReset(email: string): Promise<string | null> {
  try {
    await (await backend()).resetPassword(email);
    return null;
  } catch (error) {
    return wordsFor(error);
  }
}

/** Signed in: a short hello, then the light and your face lead you into your own dumps. */
async function greet({ isNew }: Entered): Promise<void> {
  if (getState().hello) return;
  const quick = calm();
  const { owe } = getState();
  setState({ hello: { isNew } });
  await Promise.all([pause(quick ? 700 : 1750), whenLoaded()]);
  flyHome();
  if (!owe && getState().dumps.length) go({ view: "timeline", sift: null, i: 0 });
  await pause(quick ? 0 : 260);
  setState({ gone: true });
  await pause(quick ? 60 : 540);
  setState({ gate: null, gone: false, hello: null, owe: false });
  if (!owe) return;
  await pause(350);
  void dumpIt();
}

// ---- signing out, and the profile

export function askSignOut(): void {
  const { text, draft } = getState();
  void backend().then((b) => {
    const unsent = b.unsent();
    if (!unsent && !text.trim() && !draft.length) return signOut();
    setState({ pop: null });
    ask({
      title: "sign out now?",
      body: unsent
        ? "some changes haven't reached your account yet. signing out here loses them."
        : "the dump you're writing isn't saved. signing out clears it.",
      label: "sign out anyway",
      yes: signOut,
    });
  });
}

function signOut(): void {
  setState({ sheet: null, ask: null, pop: null });
  void backend()
    .then((b) => b.signOut())
    .catch((error: unknown) => say(wordsFor(error)));
}

export async function saveProfile(name: string, avatar: AvatarChange): Promise<string | null> {
  const { account, profile } = getState();
  if (!account) return null;
  try {
    const before = profile ?? { displayName: account.name, avatarPath: null, theme: null };
    await (await backend()).saveProfile(account.uid, name.trim() || account.name, avatar, before);
    return null;
  } catch (error) {
    return wordsFor(error);
  }
}
