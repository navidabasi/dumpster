import { expect, PASSWORD, test } from "./app";

test("deleting an account needs the password, and leaves nothing behind", async ({ app, page }) => {
  await app.withDumps("one", "two");
  await app.menu("settings");
  await app.sheet.getByRole("button", { name: "delete my account" }).click();
  await expect(app.sheet).toContainText("nobody can bring them back");
  const go = app.sheet.getByRole("button", { name: "delete it all" });
  await go.click();
  await expect(app.sheet.getByRole("alert")).toBeVisible();
  await app.sheet.getByLabel("your password").fill("not my password");
  await go.click();
  await expect(app.sheet.getByRole("alert")).toContainText("password");
  expect((await app.stored()).dumps).toHaveLength(2);

  await app.sheet.getByLabel("your password").fill(PASSWORD);
  await go.click();
  await expect(page.getByText("your account is gone, with everything in it.")).toBeVisible();
  await expect(page.getByRole("button", { name: "sign up" }).first()).toBeVisible();
  expect(await app.stored()).toMatchObject({ dumps: [], folders: [], files: [] });
  await page.reload();
  await expect(page.getByRole("button", { name: "sign up" }).first()).toBeVisible();
  await expect(app.lit).toHaveCount(0);
});

test("a new password has to be hard to guess", async ({ app, page }) => {
  await app.open();
  await page.getByRole("button", { name: "sign up" }).first().click();
  await expect(app.gate).toContainText("at least 10 characters");
  await app.gate.getByLabel("Email").fill("mia@example.com");
  const tries = [
    ["short", "at least 10 characters"],
    ["1234567890", "too easy to guess"],
    ["miadumpster", "a first guess"],
  ];
  for (const [password, why] of tries) {
    await app.gate.getByLabel(/^Password/).fill(password);
    await app.gate.getByRole("button", { name: "create account" }).click();
    await expect(app.gate.getByRole("alert")).toContainText(why);
  }
  await app.signUp();
});

test("a reminder can be set, moved and turned off", async ({ app, page }) => {
  await page.addInitScript(() => {
    // the phone's maker, and someone who says yes
    const keys = { p256dh: "p", auth: "a" };
    const push = { toJSON: () => ({ endpoint: "https://push.example/1", keys }), unsubscribe: async () => true };
    let on: unknown = null;
    PushManager.prototype.getSubscription = async () => on as PushSubscription | null;
    PushManager.prototype.subscribe = async () => (on = push) as unknown as PushSubscription;
    Object.defineProperty(Notification, "permission", {
      get: () => (localStorage.getItem("yes") ? "granted" : "default"),
    });
    Notification.requestPermission = async () => {
      localStorage.setItem("yes", "1");
      return "granted";
    };
  });
  const told = () => page.evaluate(() => JSON.parse(localStorage.getItem("dumpster:local-bell") ?? "null"));
  await app.withDumps("one");
  await app.menu("settings");
  const remind = app.sheet.getByRole("switch", { name: "remind me to write" });
  await remind.click();
  await expect(remind).toBeChecked({ timeout: 25_000 });
  expect(await told()).toMatchObject({ at: "21:00", push: { endpoint: "https://push.example/1" } });
  await app.sheet.getByLabel("every day at").fill("07:30");
  await expect.poll(async () => (await told()).at).toBe("07:30");

  // it is still on the next time, and speaks the language of the phone
  await page.evaluate(() => localStorage.setItem("dumpster:lang", "fa"));
  await page.reload();
  await expect.poll(async () => (await told()).closing).toContain("پوشه");
  await page.evaluate(() => localStorage.setItem("dumpster:lang", "en"));
  await page.reload();
  await app.menu("settings");
  await expect(app.sheet.getByLabel("every day at")).toHaveValue("07:30");
  await remind.click();
  await expect(remind).not.toBeChecked();
  expect((await told()).at).toBeNull();
});
