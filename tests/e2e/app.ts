import { expect, test as base, type Locator, type Page } from "@playwright/test";

/** What local mode has stored, straight from the browser's database. */
export type Stored = {
  dumps: {
    id: string;
    body: string;
    date: string;
    fav: boolean;
    folderId: string | null;
    photos: { path: string }[];
  }[];
  folders: { id: string; name: string }[];
  files: string[];
};

export const PASSWORD = "a long password";

const PIXEL = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP8z8DAwMDAxMDAwMDAAAANHQEDasKb6QAAAABJRU5ErkJggg==",
  "base64",
);
export const picture = (name: string) => ({ name, mimeType: "image/png", buffer: PIXEL });

export class App {
  constructor(readonly page: Page) {}

  readonly box = this.page.getByLabel("what's on your mind?");
  readonly gate = this.page.getByRole("dialog", { name: /sign (up|in)/ });
  /** The dump in the light. */
  readonly lit = this.page.locator('[data-on="1"] :is(.timelineCard, .blob:not(.write), .dug)');
  readonly tabs = this.page.getByRole("navigation", { name: "Views" });
  readonly sheet = this.page.getByRole("dialog");
  readonly filters = this.page.getByRole("navigation", { name: "Show in the timeline" });

  async open(): Promise<void> {
    await this.page.goto("/");
    await expect(this.page.getByRole("button", { name: "Menu", exact: true })).toBeVisible();
    await expect(this.page.locator(".signUp, .signUpB, .accountAvatar, .face").first()).toBeAttached();
  }

  /** The dump button of whatever theme is on. */
  readonly dumpButton: Locator = this.page.locator(".pen .dumpIt, .write .dumpb");

  async dump(text: string): Promise<void> {
    await this.box.fill(text);
    await this.dumpButton.click();
  }

  async signUp(email = "mia@example.com"): Promise<void> {
    await this.gate.getByLabel("Email").fill(email);
    await this.gate.getByLabel(/^Password/).fill(PASSWORD);
    await this.gate.getByRole("button", { name: "create account" }).click();
    await expect(this.gate).toBeHidden({ timeout: 15_000 });
  }

  async tab(name: "write" | "timeline" | "month"): Promise<void> {
    await this.tabs.getByRole("button", { name }).click();
  }

  async openMenu(): Promise<void> {
    await this.page.getByRole("button", { name: "Menu", exact: true }).click();
  }

  async menu(name: string): Promise<void> {
    await this.openMenu();
    await this.sheet.getByRole("button", { name }).click();
  }

  async pickTheme(name: string): Promise<void> {
    await this.openMenu();
    await this.sheet.getByRole("button", { name, exact: true }).click();
    await this.page.keyboard.press("Escape");
    await expect(this.sheet).toHaveCount(0);
  }

  /** New accounts choose a theme after their first dump. Keeps the one that is on, and closes the menu that follows. */
  async keepTheme(): Promise<void> {
    await this.sheet.getByRole("button", { name: "keep this one" }).click();
    await expect(this.sheet).toContainText("your theme lives here.");
    await this.page.keyboard.press("Escape");
    await expect(this.sheet).toHaveCount(0);
  }

  /** Waits until the page stopped gliding: Playwright scrolls to what it presses, and mid-glide that skips a dump. */
  async still(): Promise<void> {
    const top = () => this.page.evaluate(() => document.querySelector("[data-scroll]")!.scrollTop);
    for (let before = -1, now = await top(); now !== before; now = await top()) {
      before = now;
      await this.page.waitForTimeout(500);
    }
  }

  /** Signs up and puts dumps in, dated today unless given a day. The first one ends up newest. */
  async withDumps(...bodies: (string | [body: string, date: string])[]): Promise<void> {
    await this.open();
    await this.page.getByRole("button", { name: "sign up" }).first().click();
    await this.signUp();
    await this.page.evaluate(async (list) => {
      localStorage.removeItem("dumpster:new"); // has chosen a theme already
      const db = await new Promise<IDBDatabase>((resolve) => {
        const request = indexedDB.open("dumpster-local");
        request.onsuccess = () => resolve(request.result);
      });
      const tx = db.transaction("dumps", "readwrite");
      list.forEach((item, k) => {
        const [body, date] = typeof item === "string" ? [item, new Date().toLocaleDateString("en-CA")] : item;
        const dump = { id: `d${k}`, uid: "local-mia@example.com", body, date, fav: false, folderId: null, photos: [] };
        tx.objectStore("dumps").put({ ...dump, createdAt: 1000 - k });
      });
      await new Promise((resolve) => (tx.oncomplete = resolve));
      db.close();
    }, bodies);
    await this.open();
    await expect(this.page.locator(".accountAvatar, .face").first()).toBeVisible();
  }

  async stored(): Promise<Stored> {
    return this.page.evaluate(async () => {
      const db = await new Promise<IDBDatabase>((resolve) => {
        const request = indexedDB.open("dumpster-local");
        request.onsuccess = () => resolve(request.result);
      });
      const get = <T>(request: IDBRequest<T>) =>
        new Promise<T>((resolve) => (request.onsuccess = () => resolve(request.result)));
      const store = (name: string) => db.transaction(name).objectStore(name);
      const [dumps, folders, files] = await Promise.all([
        get(store("dumps").getAll()),
        get(store("folders").getAll()),
        get(store("files").getAllKeys()),
      ]);
      db.close();
      return { dumps, folders, files: files.map(String) };
    });
  }
}

/** Every test also fails if the page logs an error, which includes anything the security policy blocks. */
export const test = base.extend<{ app: App }>({
  app: async ({ page }, run) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => {
      // some of them switch the connection off
      if (message.type() === "error" && !message.text().includes("ERR_INTERNET_DISCONNECTED"))
        errors.push(message.text());
    });
    // asked about the home screen already; home.spec.ts is about that
    await page.addInitScript(() => {
      if (!sessionStorage.getItem("asked")) localStorage.setItem("dumpster:home", "1");
      sessionStorage.setItem("asked", "1");
    });
    await run(new App(page));
    expect(errors).toEqual([]);
  },
});

export { expect };
