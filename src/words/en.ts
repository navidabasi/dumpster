import type { TroubleCode } from "@/data/errors";
import { capital, fromIso, GREGORIAN } from "@/lib/dates";
import type { ThemeName } from "@/lib/themes";
import type { View } from "@/state/store";

const MONTHS = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
];
const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

const plural = (count: number, word: string): string => `${count} ${word}${count === 1 ? "" : "s"}`;

/** "dec 24" */
function short(iso: string): string {
  const [, month, day] = iso.split("-").map(Number);
  return `${MONTHS[month - 1].slice(0, 3)} ${day}`;
}

const FULL = "it opens full screen, one tap away.";
const WINDOW = "it opens in its own window, one click away.";
const AGAIN = "you'll sign in once more there.";
const PHONE = { row: "add to home screen", title: "add dumpster to your home screen" };

/** Everything the app says. Another language is a file like this one, see fa.ts; TypeScript says what is missing. */
export const en = {
  you: "you",
  num: (count: number): string => String(count),
  dumps: (count: number): string => plural(count, "dump"),
  photos: (count: number): string => plural(count, "photo"),
  close: "Close",

  dates: {
    calendar: GREGORIAN,
    months: MONTHS,
    /** In the little month picker. */
    monthShort: (month: number): string => capital(MONTHS[month].slice(0, 3)),
    /** The names over the columns of the month, and which day (0 is sunday) comes first. */
    week: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"],
    weekStart: 1,
    today: "today",
    short,
    /** "Dec 24, 2026" */
    long: (iso: string): string => `${capital(short(iso))}, ${iso.slice(0, 4)}`,
    /** "friday 25" */
    weekday: (iso: string): string => `${DAYS[fromIso(iso).getDay()]} ${fromIso(iso).getDate()}`,
  },

  tabs: { write: "write", timeline: "timeline", month: "month" } satisfies Record<View, string>,
  views: "Views",
  themes: {
    "in the light": "in the light",
    daylight: "daylight",
    prints: "prints",
    "daylight prints": "daylight prints",
    spotlight: "spotlight",
    "lights on": "lights on",
    wax: "wax",
    landfill: "landfill",
  } satisfies Record<ThemeName, string>,

  header: {
    profile: "Your profile",
    toTop: "Back to top",
    toWriting: "dumpster, write something",
    search: "Search dumps",
    searchKeys: "Search (Cmd/Ctrl + K)",
    theme: "Change the theme",
    menu: "Menu",
  },

  write: {
    about: ["dump your ideas, thoughts, or journal.", "write it, add photos, get it out."],
    mind: "what's on your mind?",
    /** What an empty box starts them off with. One short line each. */
    hints: [
      "brain feels messy today...",
      "can't stop thinking about...",
      "today was a lot...",
      "note to self...",
      "small win today...",
      "nobody knows this, but...",
      "okay, so this happened...",
      "what if i just...",
      "things i keep putting off...",
      "best part of today...",
      "random idea...",
      "i really miss...",
      "overheard today...",
      "shower thought...",
      "dear future me...",
      "song stuck in my head...",
      "today smelled like...",
      "still laughing about...",
      "i almost said...",
      "right now i feel...",
    ],
    dump: "dump it.",
    dumping: "dumping...",
    dumped: "dumped.",
    keys: "Ctrl/Cmd + Enter to dump",
    addPhotos: "Add photos",
    goesIn: (folder: string): string => `Goes in ${folder}. Change the folder`,
    justPhotos: "just photos.",
  },

  dump: {
    like: "Add to favorites",
    unlike: "Remove from favorites",
    edit: "Edit this dump",
    stopEditing: "Stop editing",
    delete: "Delete this dump",
    open: "Open this dump",
    date: "Date of this dump",
    changeDate: "Change the date",
    putPhotos: "Put photos in this dump",
    putInFolder: "Put it in a folder",
    inFolder: (folder: string): string => `In ${folder}. Change the folder`,
    share: "Share this dump",
    shared: "Anyone with the link can see this dump. Change that",
    /** Under somebody else's dump. */
    keepCopy: "keep a copy",
    kept: "it's in your own dumps now.",
  },

  /** Next to a dump the account doesn't have yet. */
  held: {
    here: "kept right here. it sends itself once you're online.",
    sending: "sending...",
    again: "try again",
    sent: "all sent. your account has everything.",
  },

  photo: {
    all: "Photos in this dump",
    open: (k: number, total: number): string => `Open photo ${k} of ${total}`,
    one: (k: number): string => `Photo ${k}`,
    of: (k: number, total: number): string => `Photo ${k} of ${total}`,
    ofDay: (k: number, total: number, day: string): string => `Photo ${k} of ${total}, ${day}`,
    ofDraft: (k: number): string => `Photo ${k} of this draft`,
    count: (k: number, total: number): string => `${k} of ${total}`,
    show: (k: number): string => `Show photo ${k}`,
    deleteOne: (k: number): string => `Delete photo ${k}`,
    delete: "Delete this photo",
    takeOff: "Take this photo off",
    zoomIn: "Zoom in",
    zoomOut: "Zoom out",
    close: "Close photos",
    previous: "Previous photo",
    next: "Next photo",
    save: "Save this photo",
  },

  timeline: {
    show: "Show in the timeline",
    everything: "everything",
    favorites: "favorites",
    newFolder: "new folder",
    deleteFolder: "Delete this folder",
    loading: "loading your timeline...",
    noFavorites: "no favorites yet. tap the heart on any dump.",
    emptyFolder: "nothing in this folder yet.",
    empty: "your timeline is empty. first dump starts it.",
    nothing: "nothing here yet. write your first dump.",
  },

  month: {
    backTo: (month: string): string => `Back to ${month}`,
    onTo: (month: string): string => `On to ${month}`,
    previous: "Previous month",
    next: "Next month",
    previousYear: "Previous year",
    nextYear: "Next year",
    selectDays: "Select days",
    selectDumps: "Select dumps",
    selectAll: "Select all",
    deselectAll: "Deselect all",
    stop: "Stop selecting",
    deleteDays: (count: number): string => `Delete ${plural(count, "day")}`,
    deleteSelected: "Delete the selected dumps",
    delete: "Delete dump",
    deleteShort: "Delete",
    toTimeline: "Back to the timeline",
    nothing: "nothing dumped this month.",
    nothingThatDay: "nothing dumped",
    selected: (count: number): string => `${count} selected`,
    empty: (month: string, year: string): string => `no dumps in ${month} ${year}.`,
    select: (day: string): string => `Select ${day}`,
    deselect: (day: string): string => `Deselect ${day}`,
    open: (day: string): string => `Open ${day}`,
  },

  /** One dump, for whoever has the link. */
  link: {
    title: "share this dump",
    about:
      "whoever has the link sees this dump: the words, the photos and the date, in your theme. not your name, and none of your other dumps.",
    make: "make a link",
    on: "anyone with the link can see it",
    address: "The link",
    copy: "copy link",
    copied: "copied",
    send: "send it",
    see: "see what they see",
    off: "turn the link off",
    since: (day: string): string => `on since ${day}. it always shows the dump as it is now.`,
  },

  /** A folder that several people put dumps in. */
  people: {
    open: (folder: string): string => `Who is in ${folder}`,
    someone: "someone",
    you: (name: string): string => `${name} (you)`,
    made: "made this folder",
    nothing: "nothing yet",
    /** On someone's face. */
    profileOf: (name: string): string => `${name}'s profile`,
    wrote: (dumps: string, folder: string): string => `${dumps} in ${folder}`,
    all: (folder: string): string => `everyone in ${folder}`,
    changeMe: "change your name or photo",
    everyone: "everyone here sees every dump in this folder.",
    alone: "only you, for now. whoever you invite sees every dump in this folder, and can add their own.",
    /** "sara and ali", "sara, ali and 3 more" */
    names: (names: string[]): string => {
      const [first, second] = names;
      if (names.length < 3) return names.join(" and ");
      return `${first}, ${second} and ${names.length - 2} more`;
    },
    willSee: (names: string): string => `${names} will see this dump.`,
    onlyYou: "only you will see this dump.",
    invite: "invite someone",
    inviteNote: "an invite lets one person in, once, and expires after 24 hours.",
    again: "make another one",
    takeOut: (name: string): string => `Take ${name} out`,
    takeOutAsk: (name: string): string => `take ${name} out?`,
    takeOutBody: "their dumps go with them. you stop seeing each other's right away.",
    takeOutYes: "take out",
    stop: "stop sharing this folder",
    stopAsk: (folder: string): string => `stop sharing ${folder}?`,
    stopBody: (names: string): string =>
      `${names} can read along for 48 more hours, and keep a copy of what they want. after that you stop seeing each other's dumps. everyone keeps their own.`,
    stopYes: "stop sharing",
    deleteBody: (names: string): string =>
      `${names} can read along for 48 more hours, and keep a copy of what they want. then the folder goes. everyone keeps their own dumps.`,
    keepSharing: "keep sharing",
    leave: "leave this folder",
    leaveAsk: (folder: string): string => `leave ${folder}?`,
    leaveBody: "your dumps leave with you, and stay in your timeline. you stop seeing theirs.",
    leaveYes: "leave",
    stay: "stay",
    hours: (count: number): string => (count > 1 ? `${count} hours` : "less than an hour"),
    /** Next to the faces, where there is little room. */
    left: (count: number): string => `${count}h`,
    closing: (left: string): string =>
      `this folder stops being shared in ${left}. until then everyone can keep a copy of what they want.`,
    closingTitle: (folder: string): string => `${folder} stops being shared`,
    closingBody: (left: string): string =>
      `in ${left}. your own dumps stay yours. to have something of the others, open the folder and tap keep a copy.`,
    openFolder: "open the folder",
    gotIt: "got it",
    tellMe: "notify me before it closes",
  },

  join: {
    title: (name: string): string => `${name} wants to dump together with you`,
    about: (folder: string): string =>
      `you both see every dump in the folder ${folder}. everything else you write stays yours.`,
    yes: "join",
    no: "not now",
  },

  /** For someone who opened a link. */
  visit: {
    own: "write your own",
    gone: "nothing to see here. this link was turned off, or was never one.",
  },

  settings: {
    title: "settings",
    lock: "lock with a code",
    bio: (name: string): string => `open with ${name}`,
    bioNames: { face: "Face ID", touch: "Touch ID", windows: "Windows Hello", android: "fingerprint or face" },
    remind: "remind me to write",
    at: "every day at",
    homeFirst: "an iPhone only allows this once dumpster is on your home screen.",
    blocked: "notifications are off for dumpster. your phone's settings can turn them on.",
    delete: "delete my account",
  },

  lock: {
    locked: "dumpster is locked",
    type: "type your code",
    dots: (typed: number): string => `${typed} of 6 typed`,
    erase: "Erase",
    wrong: "that's not it.",
    wait: (seconds: number): string =>
      seconds > 90
        ? `too many tries. wait ${Math.ceil(seconds / 60)} minutes.`
        : `too many tries. wait ${seconds} seconds.`,
    choose: "choose a code",
    chooseBody: "six digits. dumpster asks for them when it opens on this device, or after a minute away.",
    easy: "too easy to guess. try another one.",
    again: "once more",
    againBody: "the same six digits.",
    differ: "that wasn't the same. choose again.",
    off: "turn the lock off?",
    offBody: "type your code.",
    bioTitle: (name: string): string => `open with ${name} too?`,
    bioBody: "this device checks that it's you. the code still works.",
    bioYes: "yes",
    bioNo: "just the code",
    bioFailed: "that didn't work. the code still does.",
    forgot: "forgot your code?",
    forgotBody: "sign out here, and back in with your password. your dumps are safe in your account.",
    forgotUnsent:
      "sign out here, and back in with your password. some changes haven't reached your account yet; those are lost.",
    signOut: "sign out",
    back: "try again",
  },

  goodbye: {
    title: "delete your account?",
    about: "every dump, photo and folder goes for good, on all your devices. nobody can bring them back.",
    shared:
      "folders you share close right away. to give the others two days, stop sharing first and delete your account after that.",
    password: "your password",
    google: "to be sure it's you, sign in with google once more. then come back here.",
    yes: "delete it all",
    busy: "deleting...",
    done: "your account is gone, with everything in it.",
  },

  /** What a phone shows when the app is closed. */
  bell: {
    lines: [
      "how was today? two lines will do.",
      "anything worth keeping from today?",
      "what's on your mind?",
      "one small thing from today?",
      "something you haven't said out loud?",
      "a minute for you. dump it.",
      "what made you laugh today?",
      "what are you still thinking about?",
    ],
    closing: "{folder} stops being shared in 48 hours. keep a copy of what you want.",
  },

  menu: {
    close: "Close the menu",
    theme: "theme",
    themeHint: "your theme lives here. change it any time.",
    pickTheme: "pick a theme",
    keepTheme: "keep this one",
    language: "language",
    folders: "folders",
    settings: "settings",
    signOut: "sign out",
  },

  search: {
    title: "search dumps",
    label: "Search dumps",
    hint: "a word you remember",
    short: "type at least two letters.",
    none: "no dump has those words.",
  },

  folder: {
    title: "folders",
    pick: "put it in a folder",
    none: "no folder",
    empty: "no folders yet. name your first one.",
    hint: "name a new folder",
    name: "New folder name",
    create: "Create folder",
    delete: (name: string): string => `Delete the folder ${name}`,
  },

  profile: {
    title: "profile",
    usePhoto: "use a photo",
    changePhoto: "Change your photo",
    removePhoto: "Remove your photo",
    faces: "Or pick a drawn face",
    // eslint-disable-next-line @typescript-eslint/no-unused-vars -- other languages count the faces instead
    face: (name: string, k: number): string => `Drawn face: ${name}`,
    name: "name",
    signedInAs: (email: string): string => `signed in as ${email}`,
    save: "save",
    saving: "saving...",
    wrongFile: "photos can be JPG, PNG or WEBP, up to 5MB.",
    noFace: "that face didn't load. try again.",
  },

  gate: {
    signUp: "sign up",
    signIn: "sign in",
    back: "Back to your dump",
    saves: "saves by itself once you're in.",
    why: "keep your dumps, on every device.",
    welcome: "good to have you back.",
    google: "Continue with Google",
    or: "or",
    email: "email",
    emailLabel: "Email",
    password: "password",
    passwordLabel: "Password",
    newPasswordLabel: (least: number): string => `Password, at least ${least} characters`,
    showPassword: "Show the password",
    hidePassword: "Hide the password",
    wait: "one moment...",
    newPassword: "new password",
    passwordHint: (least: number): string => `at least ${least} characters. a few words in a row work well.`,
    newPasswordWhy: "choose one you don't use anywhere else.",
    saveIt: "save it",
    create: "create account",
    known: "already have an account?",
    fresh: "new here?",
    forgot: "forgot your password?",
    noEmail: "type your email first.",
    noPassword: "type a password too.",
    emailFirst: "type your email first, then tap that again.",
    sent: "if it has an account, a link is on its way.",
    hey: (name: string): string => `hey, ${name}.`,
    welcomeBack: (name: string): string => `welcome back, ${name}.`,
    saving: "saving your dump",
    opening: "opening your dumps",
    yours: "this is yours now",
  },

  home: {
    label: "keep dumpster close",
    phone: { ...PHONE, about: FULL, steps: [] as string[] },
    computer: { row: "install the app", title: "install dumpster on your computer", about: WINDOW, steps: [] },
    iphone: {
      ...PHONE,
      about: `${FULL} ${AGAIN}`,
      steps: ["tap share. if you don't see it, tap the three dots first.", "scroll down and tap add to home screen."],
    },
    android: { ...PHONE, about: FULL, steps: ["open your browser's menu.", "tap add to home screen."] },
    mac: {
      row: "add to dock",
      title: "add dumpster to your dock",
      about: `${WINDOW} ${AGAIN}`,
      steps: ["in the menu bar, choose file, then add to dock."],
    },
    gotIt: "got it",
    notNow: "not now",
    add: "add it",
    install: "install it",
  },

  update: { ready: "a new version is ready.", refresh: "refresh", later: "Not now" },

  ask: {
    keep: "keep it",
    delete: "delete",
    dump: "delete this dump?",
    dumpGoes: "the words go for good.",
    dumpGoesWithPhotos: "the words and every photo in it go for good.",
    dumps: (count: number): string => `delete ${plural(count, "dump")}?`,
    dumpsGo: "the words and every photo in them go for good.",
    deleteThem: (count: number): string => `delete ${count > 1 ? "them" : "it"}`,
    days: "delete these days?",
    daysGo: (count: number): string => `${plural(count, "day")} of dumps go for good, photos included.`,
    photo: "delete this photo?",
    photoGoes: "the words stay, the photo goes for good.",
    folder: (name: string): string => `delete the folder ${name}?`,
    folderGoes: "the dumps inside stay in your timeline.",
    deleteFolder: "delete folder",
    takeOff: "take this photo off?",
    takeOffDraft: "it only comes off this draft.",
    takeItOff: "take it off",
    signOut: "sign out now?",
    unsent: "some changes haven't reached your account yet. signing out here loses them.",
    unsaved: "the dump you're writing isn't saved. signing out clears it.",
    signOutAnyway: "sign out anyway",
    stay: "stay",
  },

  say: {
    needsWords: "a dump needs a few words. to get rid of it, use the bin.",
    tooLong: "that's too long for one dump. try it in two.",
    writeFirst: "write something before you dump it.",
    safeHere: "you're offline. your dump is safe here. it only needs an account once you're back.",
    photoKinds: "photos can be JPG, PNG or WEBP. one of these didn't open.",
    photoCount: (most: number): string => `up to ${most} photos in one dump.`,
  },

  /** Short, because on the sign-up page they get one line. */
  trouble: {
    "wrong-password": "that email and password don't match.",
    "email-in-use": "that email has an account. sign in instead.",
    "bad-email": "that email doesn't look right.",
    "weak-password": "at least 10 characters for the password.",
    "long-password": "that password is too long.",
    "simple-password": "too easy to guess. mix it up more.",
    "own-password": "your email or dumpster is a first guess. add more.",
    "leaked-password": "that one is in a list of leaked passwords. pick another.",
    "popup-closed": "google didn't finish. try again?",
    disabled: "this account is switched off.",
    confirm: "check your email. the link in it lets you in.",
    confirmed: "your email is confirmed. now sign in.",
    "old-link": "that link is too old. ask for a new one.",
    "old-invite": "this invite was used, or is older than a day. ask for a new one.",
    "own-invite": "this is your own invite. send it to someone else.",
    "folder-full": "there's no room for one more in this folder.",
    "sign-in-again": "sign in once more first, to be sure it's you.",
    gone: "that isn't there any more.",
    "too-many": "that's a lot at once. wait a few minutes.",
    offline: "you're offline. try again in a moment.",
    unreachable: "dumpster is out of reach. try again in a moment.",
    "signed-out": "sign in again to send this.",
    "not-set-up": "this way in isn't set up yet.",
    "storage-full": "there's no room left to save that.",
    "photos-missing": "a photo got lost on the way. try again.",
    busy: "that didn't save. try again in a moment.",
    refused: "that didn't save. try again in a moment.",
    unknown: "something went wrong. try again.",
  } satisfies Record<TroubleCode, string>,

  /** Said by the page itself, while the app is not there yet; see src/lib/late.ts. */
  late: {
    opening: "opening...",
    slow: "the connection is slow.",
    old: "this browser is too old for dumpster. update it, or try another one.",
    again: "try again",
  },

  lost: { title: "nothing was dumped here.", write: "write something" },
};

export type Words = typeof en;
