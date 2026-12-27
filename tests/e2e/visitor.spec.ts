import { expect, PASSWORD, picture, test } from "./app";

test("the first dump waits for the account, survives a reload, and is saved once", async ({ app, page }) => {
  await app.open();
  await expect(page.locator(".topBar").getByRole("button", { name: "sign up" })).toBeVisible();

  await app.box.fill("first one. no idea what goes in here yet.");
  await page.getByRole("button", { name: "Add to favorites" }).click();
  await page.getByLabel("Add photos").setInputFiles([picture("one.png"), picture("two.png")]);
  await expect(page.locator(".pen .cnt")).toHaveText("2");
  await page.getByRole("button", { name: "Put it in a folder" }).click();
  await page.getByLabel("New folder name").fill("Walks");
  await page.getByRole("button", { name: "Create folder" }).click();
  await expect(page.locator(".pen .keys")).toContainText("walks");

  await app.dumpButton.click();
  await expect(app.gate).toContainText("first one. no idea what goes in here yet.");
  await expect(app.gate).toContainText("saves by itself once you're in.");

  await page.reload();
  await expect(app.gate).toContainText("first one. no idea what goes in here yet.");
  await expect(page.locator(".pen .cnt")).toHaveText("2");

  await app.signUp();
  await expect(app.lit).toContainText("first one. no idea", { timeout: 15_000 });
  await expect(app.lit.locator(".snap img")).toHaveCount(2);
  await expect(app.lit.locator(".snap img").first()).toHaveJSProperty("naturalWidth", 2);
  await expect(app.lit.getByRole("button", { name: "Remove from favorites" })).toHaveAttribute("aria-pressed", "true");
  await expect(app.lit).toContainText("walks");

  for (const again of [false, true]) {
    if (again) await app.open();
    const { dumps, folders, files } = await app.stored();
    expect(dumps).toHaveLength(1);
    expect(dumps[0]).toMatchObject({ fav: true, folderId: folders[0].id });
    expect(folders.map((folder) => folder.name)).toEqual(["walks"]);
    expect(files).toHaveLength(2);
    await expect(app.box).toHaveValue("");
  }
});

test("a dump waiting in two tabs is still saved once", async ({ app, page, context }) => {
  await app.open();
  await app.dump("only one of me");
  await expect(app.gate).toBeVisible();
  const other = await context.newPage();
  await other.goto("/");
  await expect(other.getByRole("dialog", { name: "sign up" })).toContainText("only one of me");

  await app.signUp();
  await expect(app.lit).toContainText("only one of me", { timeout: 15_000 });
  await other.reload();
  await expect(other.locator(".accountAvatar")).toBeVisible();
  await other.waitForTimeout(1500);
  expect((await app.stored()).dumps).toHaveLength(1);
  await page.close();
});

test("a failed sign-in explains itself and loses nothing", async ({ app, page }) => {
  await app.open();
  await app.dump("hold on to this");
  await app.gate.getByRole("button", { name: "create account" }).click();
  await expect(app.gate.getByRole("alert")).toHaveText("type your email first.");
  await app.gate.getByLabel("Email").fill("mia@example.com");
  await app.gate.getByLabel(/^Password/).fill("short");
  await page.keyboard.press("Enter");
  await expect(app.gate.getByRole("alert")).toHaveText("at least 10 characters for the password.");

  await expect(app.gate.getByRole("button", { name: "forgot your password?" })).toHaveCount(0);
  await app.gate.getByRole("button", { name: "sign in" }).click();
  await app.gate.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.keyboard.press("Enter");
  await expect(app.gate.getByRole("alert")).toHaveText("that email and password don't match.");
  await app.gate.getByRole("button", { name: "forgot your password?" }).click();
  await expect(app.gate.getByRole("status")).toContainText("a link is on its way");

  await page.keyboard.press("Escape");
  await expect(app.gate).toBeHidden();
  await expect(app.box).toHaveValue("hold on to this");
  await page.reload();
  await expect(app.box).toHaveValue("hold on to this");
  await expect(app.gate).toHaveCount(0);
});

test("Google signs in and greets, and coming back is a welcome back", async ({ app, page }) => {
  await app.open();
  await page.getByRole("button", { name: "sign up" }).first().click();
  await app.gate.getByRole("button", { name: "Continue with Google" }).click();
  await expect(app.gate).toContainText("hey, you.");
  await expect(app.gate).toBeHidden({ timeout: 15_000 });
  await app.dump("one for later");
  await expect(app.lit).toContainText("one for later");
  await app.keepTheme();
  await app.menu("sign out");
  await page.locator(".topBar").getByRole("button", { name: "sign up" }).click();
  await app.gate.getByRole("button", { name: "Continue with Google" }).click();
  await expect(app.gate).toContainText("welcome back, you.");
  await expect(app.lit).toContainText("one for later", { timeout: 15_000 });
});

test("photos of the wrong kind are turned away, and five is the most", async ({ app, page }) => {
  await app.open();
  const input = page.getByLabel("Add photos");
  await input.setInputFiles([{ name: "a.gif", mimeType: "image/gif", buffer: Buffer.from("GIF89a") }]);
  await expect(page.getByRole("status").filter({ hasText: "JPG, PNG or WEBP" })).toBeVisible();
  await input.setInputFiles(Array.from({ length: 7 }, (_, k) => picture(`${k}.png`)));
  await expect(page.locator(".pen .snap")).toHaveCount(5);
  await page.getByRole("button", { name: "Take this photo off" }).first().click();
  await app.sheet.getByRole("button", { name: "take it off" }).click();
  await expect(page.locator(".pen .snap")).toHaveCount(4);
  await page.reload();
  await expect(page.locator(".pen .snap")).toHaveCount(4);
});

test("nobody gets a photo without signing in", async ({ page }) => {
  expect((await page.request.get("/files/users/mia/avatar/a.png")).status()).toBe(401);
});

test("the link in Supabase's own email ends at signing in, and leaves nothing in the address", async ({
  app,
  page,
}) => {
  for (const [hash, words] of [
    ["access_token=secret&refresh_token=secret&type=signup", "your email is confirmed. now sign in."],
    ["error=access_denied&error_code=otp_expired", "that link is too old. ask for a new one."],
  ]) {
    await page.goto(`/?again=${hash.length}#${hash}`);
    await expect(app.gate.getByRole("alert")).toHaveText(words);
    expect(page.url()).not.toContain("#");
  }
});
