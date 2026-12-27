import { nameFrom } from "@/lib/text";
import { isTrouble, Trouble } from "./errors";
import type { Remote } from "./remote";
import { MAX_NAME, type News } from "./types";

// Talks to worker/. The sign-in is in a cookie that no script can see, this one included.

const SIGNED_IN = "dumpster-in";

/**
 * On a filtered connection anything can answer: only an answer in our own words counts, the rest is the same
 * as no answer. `read` takes what we came for out of a good one.
 */
async function ask<T>(path: string, init: RequestInit, seconds: number, read: (answer: Response) => Promise<T>) {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), seconds * 1000);
  try {
    const answer = await fetch(path, { ...init, signal: stop.signal });
    if (answer.ok) return await read(answer);
    const { code } = (await answer.json()) as { code?: unknown };
    throw new Trouble(isTrouble(code) ? code : "unknown");
  } catch (error) {
    if (error instanceof Trouble) throw error;
    throw new Trouble(navigator.onLine ? "unreachable" : "offline", error);
  } finally {
    clearTimeout(timer);
  }
}

const post = <T>(path: string, body: unknown, seconds = 30): Promise<T> =>
  ask(
    `/api/${path}`,
    { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) },
    seconds,
    (answer) => answer.json() as Promise<T>,
  );

const enter = async (path: string, body: unknown): Promise<boolean> =>
  (await post<{ isNew: boolean }>(path, body)).isNew;

export const http: Remote = {
  mightBeIn: () => document.cookie.includes(`${SIGNED_IN}=1`),
  signUp: (email, password) => enter("sign-up", { email, password }),
  signIn: (email, password) => enter("sign-in", { email, password }),
  google: () =>
    new Promise((_, reject) => {
      // they came back with the back button, and the browser shows this page as they left it
      addEventListener("pageshow", () => reject(new Trouble("popup-closed")), { once: true });
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- it is our server, not a page
      location.assign(`/api/google?lang=${document.documentElement.lang}`);
    }),
  resetPassword: (email) => post("reset", { email }),
  useLink: (link, password) => enter("link", { link, password }),
  async signOut() {
    // without a connection this at least makes the browser forget; state/account.ts asks again later
    document.cookie = `${SIGNED_IN}=; Path=/; Max-Age=0`;
    await post("sign-out", {});
  },

  goodbye: (password) => post("goodbye", { password }, 60),

  async sync(op, since, uid, known) {
    const news = await post<News>("sync", { op, since, uid, known }, 60);
    const { account } = news;
    return { ...news, account: { ...account, name: nameFrom(account.name, account.email).slice(0, MAX_NAME) } };
  },
  putFile: (path, body) =>
    ask(`/files/${path}`, { method: "PUT", body, headers: { "Content-Type": body.type } }, 180, async () => {}),
  getFile: (path) =>
    ask(`/files/${path}`, {}, 120, async (answer) => {
      const blob = await answer.blob();
      if (!blob.type.startsWith("image/")) throw new Trouble("unreachable");
      return blob;
    }),

  share: async (dump, on) => void (await post("share", { dump, on })),
  see: (link) => post("see", { link }),
  invite: async (folder) => (await post<{ link: string }>("invite", { folder })).link,
  invited: (link) => post("invited", { link }),
  join: async (link) => (await post<{ folder: string }>("join", { link })).folder,

  bellKey: async () =>
    (await ask("/api/bell", {}, 30, (answer) => answer.json() as Promise<{ key: string | null }>)).key,
  bell: (bell) => post("bell", bell),
};
