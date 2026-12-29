import { remote } from "@/data";
import { isTrouble, Trouble, type TroubleCode } from "@/data/errors";
import { change, close, isWaiting as isUnsent, open, type Seen } from "@/data/outbox";
import { type Account, type AvatarChange, extensionFor, MAX_AVATAR_BYTES, MAX_NAME, type News } from "@/data/types";
import { newId } from "@/lib/id";
import { shrink } from "@/lib/shrink";
import { clearDraft, isWaiting, keepDraft, restoreDraft, setWaiting } from "./draft";
import { dumpIt, forgetDumps, receive, whenLoaded } from "./dumps";
import { wordsFor, wordsNow } from "./lang";
import { flyHome } from "./motion";
import { restoreBell, silence } from "./bell";
import { removeLock } from "./lock";
import { ask, go, say, showFavorite } from "./nav";
import { forgetPhotos, showPhotoFrom } from "./photos";
import { calm, rig } from "./rig";
import { getState, setState, subscribe } from "./store";
import { keepInvite, readInvite, visit } from "./sharing";
import { adoptTheme, letChoose, saveTheme, stillPicking } from "./theme";

const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** Who is signed in here, so the app opens without asking. The sign-in itself is out of reach, in a cookie. */
const WHO_KEY = "dumpster:who";
/** They signed out without a connection: the server still has to hear about it. */
const BYE_KEY = "dumpster:bye";

function readWho(): Account | null {
  try {
    return JSON.parse(localStorage.getItem(WHO_KEY) ?? "null") as Account | null;
  } catch {
    return null;
  }
}
/** null takes it away. */
function note(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // private browsing: they sign in again next time
  }
}
const isLeaving = (): boolean => {
  try {
    return localStorage.getItem(BYE_KEY) !== null;
  } catch {
    return false;
  }
};

/** Brings back the draft and finds out who is here. Runs once, when the page has loaded. */
export function start(): () => void {
  // a link or an invite opened in a tab where the app is already running
  const onHash = () => void (addressed() && location.reload());
  window.addEventListener("hashchange", onHash);
  const stop = begin();
  return () => {
    window.removeEventListener("hashchange", onHash);
    stop();
  };
}

/** What the address brings along: "/#see=..." or "/#join=...". */
const addressed = (): [what: string, code: string] | null => {
  const [, what, code] = /^#(see|join)=([\w-]{8,40})$/.exec(location.hash) ?? [];
  return what ? [what, code] : null;
};

function begin(): () => void {
  const [what, code] = addressed() ?? [];
  if (what === "see") {
    void visit(code!);
    return () => {};
  }
  if (what === "join") {
    history.replaceState(null, "", location.pathname);
    keepInvite(code!);
  }
  restoreDraft();
  const stop = subscribe(() => keepDraft(getState()));
  void findOut();
  window.addEventListener("storage", onOtherTab);
  window.addEventListener("online", onOnline);
  return () => {
    stop();
    window.removeEventListener("storage", onOtherTab);
    window.removeEventListener("online", onOnline);
  };
}

/**
 * Without a mail service Supabase sends its own emails. The link in those goes to Supabase first, and only then here,
 * with a sign-in in the address that we don't use: scripts could read it.
 * shortcut: a forgotten password can't be changed this way, it needs the mail service from the README.
 */
function supabaseSays(): TroubleCode | null {
  const said = new URLSearchParams(location.hash.slice(1));
  if (said.has("error_code")) return "old-link";
  if (!said.has("access_token")) return null;
  return said.get("type") === "recovery" ? "not-set-up" : "confirmed";
}

async function findOut(): Promise<void> {
  // the way back from Google, or from the link in an email, or from a notification
  const back = new URLSearchParams(location.search);
  const [came, link] = [back.get("in"), back.get("link")];
  const fav = back.has("fav");
  if (came || link || fav) history.replaceState(null, "", location.pathname);
  if (fav) void whenLoaded().then(showFavorite);
  if (link) {
    arrive(readWho());
    if (back.get("new")) {
      newPasswordFor = link;
      return setState({ gate: "new", owe: isWaiting() });
    }
    return comeIn((far) => far.useLink(link));
  }
  if (isTrouble(came)) {
    arrive(readWho());
    return setState({ gate: "in", owe: isWaiting(), gateTrouble: came });
  }
  if (came) return comeIn(async () => came === "new");

  const from = supabaseSays();
  if (from) {
    history.replaceState(null, "", location.pathname);
    arrive(readWho());
    if (!getState().account) setState({ gate: "in", owe: isWaiting(), gateTrouble: from });
    return;
  }

  const known = readWho();
  if (known) return arrive(known);
  if (isLeaving()) {
    void sayBye();
    return arrive(null);
  }
  const far = await remote();
  if (!far.mightBeIn()) return arrive(null);
  // the browser forgot who it was; Safari does after a week away
  try {
    const news = await far.sync(null, null);
    arrive(news.account, news);
  } catch {
    arrive(null);
  }
}

/** Back from somewhere else, and in: all that is missing is the account itself. */
async function comeIn(way: (far: Far) => Promise<boolean>): Promise<void> {
  setState({ ready: true, gate: "in", owe: isWaiting(), coming: true });
  await enter(way);
  setState({ coming: false });
}

function onOtherTab(event: StorageEvent): void {
  if (event.key === WHO_KEY && !entering) arrive(readWho(), undefined, true);
}

function onOnline(): void {
  if (isLeaving()) void sayBye();
  // they pressed "dump it." without a connection and without an account
  const { account, gate, ready } = getState();
  if (ready && !account && !gate && isWaiting()) setState({ gate: "up", owe: true });
}

/** The sign-up page is talking to the account, and will take it from here once that works. */
let entering = false;

/** Puts an account on screen, or takes it off. `news` is what it just answered, if it did. */
function arrive(account: Account | null, news?: News, elsewhere = false): void {
  const before = getState().account;
  if (before?.uid === account?.uid && getState().ready) {
    // signed in again, because the last sign-in was over
    if (account && news) void open(account, listener(account), news);
    return;
  }
  // someone else signs in here while the last one still had something to send: that waits for them
  if (before) leave(elsewhere || (account !== null && isUnsent()));
  if (!account) {
    setState({ ready: true });
    void readInvite();
    // they pressed "dump it." and reloaded, or came back later: carry on where they were
    if (isWaiting() && navigator.onLine) setState({ gate: "up", owe: true });
    return;
  }
  note(WHO_KEY, JSON.stringify(account));
  note(BYE_KEY, null);
  setState({ ready: true, account, loaded: false, picking: stillPicking(account.uid) });
  void open(account, listener(account), news);
  restoreBell(account.uid);
  void readInvite();
  // signed in some other way than through the page that is open, for instance in another tab
  if (!entering && !getState().hello) {
    const waiting = isWaiting();
    setState({ gate: null, owe: false });
    if (waiting) void whenLoaded().then(dumpIt);
  }
}

function listener(account: Account) {
  let first = true;
  return {
    see(seen: Seen) {
      if (getState().account?.uid !== account.uid) return;
      receive(seen);
      if (!seen.heard || !first) return;
      first = false;
      if (seen.profile?.theme) adoptTheme(seen.profile.theme);
      else saveTheme(); // a new account
    },
    sent: () => say(wordsNow().held.sent),
    refused: (code: TroubleCode) => say(wordsNow().trouble[code]),
    signedOut() {
      note(WHO_KEY, null);
      // what they are writing is still theirs
      const { text, draft, draftFav } = getState();
      arrive(null);
      setState({ text, draft, draftFav });
    },
  };
}

/** Clears the last account off the screen, out of memory and off this phone. */
function leave(keep = false): void {
  void close(keep);
  silence();
  forgetDumps();
  forgetPhotos();
  clearDraft();
  go({
    account: null,
    profile: null,
    loaded: false,
    dumps: [],
    theirs: [],
    folders: [],
    held: {},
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
    about: null,
    whose: null,
    invite: null,
    query: "",
    filing: null,
    photo: null,
    from: null,
    notice: "",
  });
  rig.section = 0;
}

// ---- the sign-up page

export function openGate(): void {
  setState({ gate: "up", gone: false, owe: false, pop: null, sheet: null });
}

/** The sign-in is over, and something is waiting for the next one. */
export function signInAgain(): void {
  openGate();
  setState({ gate: "in" });
}

export function closeGate(): void {
  setWaiting(false);
  setState({ gone: true });
  // `owe` stays until the page is out of sight, so its words don't change on the way
  setTimeout(
    () => getState().gone && !getState().hello && setState({ gate: null, gone: false, owe: false, gateTrouble: null }),
    360,
  );
}

type Far = Awaited<ReturnType<typeof remote>>;

/** Runs one of the ways in, see below. Resolves with what to tell them if it did not work, or null if it did. */
async function enter(way: (far: Far) => Promise<boolean>): Promise<string | null> {
  entering = true;
  try {
    const far = await remote();
    const isNew = await way(far);
    // signed in, but a lost answer here would look as if it hadn't worked
    const news = await far.sync(null, null).catch(() => far.sync(null, null));
    if (isNew) letChoose(news.account.uid);
    arrive(news.account, news);
    if (getState().gate) void greet(isNew);
    return null;
  } catch (error) {
    if (error instanceof Trouble) setState({ gateTrouble: error.code });
    return wordsFor(error);
  } finally {
    entering = false;
  }
}

export const enterWithGoogle = (): Promise<string | null> => enter((far) => far.google());

export const enterWith = (mode: "up" | "in", email: string, password: string): Promise<string | null> =>
  enter((far) => (mode === "up" ? far.signUp(email, password) : far.signIn(email, password)));

/** From the link in the email they asked for. */
let newPasswordFor = "";
export const enterWithNewPassword = (password: string): Promise<string | null> =>
  enter((far) => far.useLink(newPasswordFor, password));

export async function sendReset(email: string): Promise<string | null> {
  try {
    await (await remote()).resetPassword(email);
    return null;
  } catch (error) {
    return wordsFor(error);
  }
}

/** Signed in: a short hello, then the light and your face lead you into your own dumps. */
async function greet(isNew: boolean): Promise<void> {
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
  setState({ gate: null, gone: false, hello: null, owe: false, gateTrouble: null });
  if (!owe) return;
  await pause(350);
  void dumpIt();
}

// ---- signing out, and the profile

export function askSignOut(): void {
  const { text, draft } = getState();
  if (!isUnsent() && !text.trim() && !draft.length) return signOut();
  const t = wordsNow().ask;
  ask({
    title: t.signOut,
    body: isUnsent() ? t.unsent : t.unsaved,
    label: t.signOutAnyway,
    no: t.stay,
    icon: "exit",
    yes: signOut,
  });
}

export function signOut(): void {
  setState({ sheet: null });
  removeLock();
  note(BYE_KEY, "1");
  note(WHO_KEY, null);
  arrive(null);
  void sayBye();
}

/** Deletes the account, and then everything of it on this phone. Resolves with what went wrong, if anything did. */
export async function deleteAccount(password: string): Promise<string | null> {
  try {
    await (await remote()).goodbye(password);
  } catch (error) {
    return wordsFor(error);
  }
  removeLock();
  note(WHO_KEY, null);
  arrive(null);
  say(wordsNow().goodbye.done);
  return null;
}

async function sayBye(): Promise<void> {
  try {
    await (await remote()).signOut();
    note(BYE_KEY, null);
  } catch {
    // again as soon as there is a connection
  }
}

export async function saveProfile(name: string, avatar: AvatarChange): Promise<string | null> {
  const { account, profile } = getState();
  if (!account) return null;
  try {
    const photos = new Map<string, Blob>();
    let path = avatar.kind === "keep" ? (profile?.avatarPath ?? null) : null;
    if (avatar.kind === "set") {
      const face = await shrink(avatar.file, true);
      if (face.size > MAX_AVATAR_BYTES) return wordsNow().profile.wrongFile;
      path = `users/${account.uid}/avatar/${newId()}.${extensionFor(face.type)}`;
      photos.set(path, face);
      showPhotoFrom(path, face);
    }
    const typed = [...name.trim()].slice(0, MAX_NAME).join("");
    await change({ do: "profile", name: typed || account.name, avatar: path }, photos);
    return null;
  } catch (error) {
    return error instanceof Trouble ? wordsFor(error) : wordsNow().profile.wrongFile;
  }
}
