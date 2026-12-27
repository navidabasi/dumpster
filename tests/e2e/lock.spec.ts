import type { Page } from "@playwright/test";
import { type App, expect, picture, test } from "./app";

const CODE = "258036";

async function putLockOn({ app, page }: { app: App; page: Page }): Promise<void> {
  await app.menu("settings");
  await app.sheet.getByRole("switch", { name: "lock with a code" }).click();
  await expect(app.sheet).toContainText("choose a code");
  await page.keyboard.type(CODE);
  await expect(app.sheet).toContainText("once more");
  await page.keyboard.type(CODE);
  await expect.poll(() => page.evaluate(() => localStorage.getItem("dumpster:lock"))).not.toBeNull();
}
/** Whether this computer has Windows Hello or Touch ID is not up to the tests. */
const withoutFace = (page: Page) =>
  page.addInitScript(() => {
    PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable = async () => false;
  });
const lock = (page: Page) => page.getByRole("dialog", { name: "dumpster is locked" });

test("a code keeps the app shut, also after it was opened again", async ({ app, page }) => {
  await withoutFace(page);
  await app.withDumps("nobody may read this");
  await app.menu("settings");
  await app.sheet.getByRole("switch", { name: "lock with a code" }).click();
  await page.keyboard.type("123456");
  await expect(app.sheet).toContainText("too easy to guess");
  await page.keyboard.type(CODE);
  await expect(app.sheet).toContainText("once more");
  await page.keyboard.type("258037");
  await expect(app.sheet).toContainText("that wasn't the same");
  for (const digit of CODE) await app.sheet.getByRole("button", { name: digit, exact: true }).click();
  await expect(app.sheet).toContainText("once more");
  for (const digit of CODE) await app.sheet.getByRole("button", { name: digit, exact: true }).click();
  await expect(app.sheet.getByRole("switch", { name: "lock with a code" })).toBeChecked();
  expect(await page.evaluate(() => localStorage.getItem("dumpster:lock"))).not.toContain(CODE);

  await page.reload();
  await expect(lock(page)).toBeVisible();
  await expect(page.getByText("nobody may read this")).toBeHidden();
  await expect(app.tabs).toBeHidden();
  await page.keyboard.press("Control+k");
  await page.keyboard.press("Escape");
  await expect(lock(page)).toBeVisible();
  await page.keyboard.type("111111");
  await expect(lock(page)).toContainText("that's not it.");
  await page.keyboard.type(CODE);
  await expect(lock(page)).toHaveCount(0);
  await expect(app.tabs).toBeVisible();

  // and off again, with the same code
  await app.menu("settings");
  await app.sheet.getByRole("switch", { name: "lock with a code" }).click();
  await page.keyboard.type(CODE);
  await expect(app.sheet.getByRole("switch", { name: "lock with a code" })).not.toBeChecked();
  await page.reload();
  await expect(app.tabs).toBeVisible();
  await expect(lock(page)).toHaveCount(0);
});

test("guessing takes longer and longer, and opening the app again doesn't help", async ({ app, page }) => {
  await withoutFace(page);
  await app.withDumps("nobody may read this");
  await putLockOn({ app, page });
  await page.reload();
  for (let k = 0; k < 5; k++) {
    await expect(lock(page).getByRole("img", { name: "0 of 6 typed" })).toBeVisible();
    await page.keyboard.type("111111");
    await expect(lock(page).getByRole("alert")).toContainText(k < 4 ? "that's not it." : "too many tries");
  }
  await page.reload();
  await expect(lock(page)).toContainText("too many tries. wait");
  await page.keyboard.type(CODE);
  await expect(lock(page)).toBeVisible();
});

test("it shuts as soon as it is out of sight, but choosing a photo is no reason to", async ({ app, page }) => {
  await withoutFace(page);
  await app.withDumps("nobody may read this");
  await putLockOn({ app, page });
  await expect(app.sheet.getByRole("switch", { name: "lock with a code" })).toBeChecked();
  await page.keyboard.press("Escape");
  const look = (hidden: boolean, later = 0) =>
    page.evaluate(
      ([hidden, later]) => {
        Object.defineProperty(document, "hidden", { configurable: true, value: hidden });
        const now = Date.now() + Number(later);
        Date.now = () => now;
        document.dispatchEvent(new Event("visibilitychange"));
      },
      [hidden, later],
    );
  await look(true);
  await expect(app.tabs).toBeHidden();
  await look(false);
  await expect(lock(page)).toBeVisible();
  await page.keyboard.type(CODE);
  await expect(lock(page)).toHaveCount(0);
  await expect(app.tabs).toBeVisible();

  // stopped before it heard that it was leaving
  await look(false);
  await expect(lock(page)).toBeVisible();
  await page.keyboard.type(CODE);
  await expect(lock(page)).toHaveCount(0);

  // some phones open another app to choose a photo
  const choose = async () => {
    const chooser = page.waitForEvent("filechooser");
    await page.getByLabel("Add photos").click();
    return chooser;
  };
  await choose();
  await look(true);
  await expect(app.tabs).toBeHidden();
  await look(false, 20_000);
  await expect(app.tabs).toBeVisible();
  await expect(lock(page)).toHaveCount(0);
  const chooser = await choose();
  await chooser.setFiles([picture("one.png")]);
  await look(true);
  await look(false);
  await expect(lock(page)).toBeVisible();
});

test("coming back asks for a face once, however often the phone says so", async ({ app, page }) => {
  await page.addInitScript(() => {
    const counted = window as unknown as { asked: number };
    counted.asked = 0;
    navigator.credentials.get = () => {
      counted.asked++;
      return new Promise(() => {}); // still looking
    };
  });
  await app.withDumps("only mine");
  await putLockOn({ app, page });
  await page.evaluate(() => {
    const lock = JSON.parse(localStorage.getItem("dumpster:lock")!);
    localStorage.setItem("dumpster:lock", JSON.stringify({ ...lock, bio: "AAAA" }));
  });
  await page.reload();
  await expect(lock(page)).toBeVisible();
  await page.evaluate(() => {
    for (let k = 0; k < 3; k++) document.dispatchEvent(new Event("visibilitychange"));
  });
  expect(await page.evaluate(() => (window as unknown as { asked: number }).asked)).toBe(1);
});

test("whoever forgot the code signs out, and the lock goes with it", async ({ app, page }) => {
  await withoutFace(page);
  await app.withDumps("safe in the account");
  await putLockOn({ app, page });
  await page.reload();
  await lock(page).getByRole("button", { name: "forgot your code?" }).click();
  await lock(page).getByRole("button", { name: "sign out" }).click();
  await expect(page.getByRole("button", { name: "sign up" }).first()).toBeVisible();
  await expect(page.getByText("safe in the account")).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("dumpster:lock"))).toBeNull();
  expect((await app.stored()).dumps).toHaveLength(1);
});

test("Face ID, or whatever the device has, opens it by itself", async ({ app, page, baseURL }) => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: { protocol: "ctap2", transport: "internal", hasUserVerification: true, isUserVerified: true },
  });
  // these only work on a name, not on a number
  const home = baseURL!.replace("127.0.0.1", "localhost");
  app.open = async () => {
    await page.goto(home);
    await expect(page.locator(".signUp, .signUpB, .accountAvatar, .face").first()).toBeAttached();
  };
  await app.withDumps("only mine");
  await putLockOn({ app, page });
  await app.sheet.getByRole("button", { name: "yes" }).click();
  await expect(app.sheet.getByRole("switch", { name: /^open with/ })).toBeChecked();
  await page.reload();
  await expect(app.tabs).toBeVisible();
  await expect(lock(page)).toHaveCount(0);
});
