import type { Bell, Invited, News, Op, Seen } from "./types";

/**
 * The far side: our server (http.ts), or local.ts, which keeps everything in this browser and only pretends
 * to sign you in. Everything here rejects with a Trouble.
 */
export interface Remote {
  /** Whether someone may be signed in here, although this browser forgot who. */
  mightBeIn(): boolean;
  /** Both resolve with whether the account is new. */
  signUp(email: string, password: string): Promise<boolean>;
  signIn(email: string, password: string): Promise<boolean>;
  /** Leaves the page; coming back is up to state/account.ts. In local mode it is over at once. */
  google(): Promise<boolean>;
  resetPassword(email: string): Promise<void>;
  /** What the links in our emails lead to: proves the email is theirs, and changes the password if there is one. */
  useLink(link: string, password?: string): Promise<boolean>;
  signOut(): Promise<void>;
  /** Deletes the account they are signed in to. */
  goodbye(password: string): Promise<void>;

  /** Does one thing for `uid`, if there is one to do, and tells what is new. `known` is the mark of what is shared. */
  sync(op: Op | null, since: string | null, uid?: string, known?: string): Promise<News>;
  putFile(path: string, blob: Blob): Promise<void>;
  getFile(path: string): Promise<Blob>;

  /** Turns the link to a dump on or off. */
  share(dump: string, on: boolean): Promise<void>;
  see(link: string): Promise<Seen>;
  /** The three of an invite: making one, reading it, using it. */
  invite(folder: string): Promise<string>;
  invited(link: string): Promise<Invited>;
  join(link: string): Promise<string>;

  /** What a phone needs to ask its maker for notifications. Null when our server can't send any. */
  bellKey(): Promise<string | null>;
  bell(bell: Bell | { drop: string }): Promise<void>;
}
