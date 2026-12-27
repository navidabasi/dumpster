import type { Page } from "@playwright/test";
import { type App, expect, PASSWORD, test } from "./app";

const signOut = (app: App) => app.menu("sign out");

/** Makes an account, or goes back to one, from wherever the page is. */
async function signIn(app: App, page: Page, email: string): Promise<void> {
  await page.getByRole("button", { name: "sign up" }).first().click();
  await app.gate.getByRole("button", { name: "sign in" }).click();
  await app.gate.getByLabel("Email").fill(email);
  await app.gate.getByLabel(/^Password/).fill(PASSWORD);
  await app.gate.getByRole("button", { name: "sign in", exact: true }).first().click();
  await expect(app.gate).toBeHidden({ timeout: 15_000 });
}

/** Mia has a folder with one dump in it, and an invite for it. */
async function invited(app: App, page: Page): Promise<string> {
  await app.withDumps("ours to share", "only for me");
  await app.tab("timeline");
  await expect(app.lit).toContainText("ours to share");
  await app.openMenu();
  await app.sheet.getByRole("button", { name: "folders" }).click();
  await app.sheet.getByLabel("Folder name").fill("evenings");
  await page.keyboard.press("Enter");
  await expect(app.sheet.getByRole("button", { name: /^evenings/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await app.lit.getByRole("button", { name: "Edit" }).click();
  await app.lit.getByRole("button", { name: "Put it in a folder" }).click();
  await app.sheet.getByRole("button", { name: /^evenings/ }).click();
  await expect.poll(async () => (await app.stored()).dumps.filter(({ folderId }) => folderId).length).toBe(1);
  await page.keyboard.press("Escape");
  await app.filters.getByRole("button", { name: /^evenings/ }).click();
  await app.filters.getByRole("button", { name: "Who is in evenings" }).click();
  await expect(app.sheet).toContainText("only you, for now");
  await expect(app.sheet).toContainText("expires after 24 hours");
  await app.sheet.getByRole("button", { name: "invite someone" }).click();
  const invite = await app.sheet.getByLabel("The link").inputValue();
  await page.keyboard.press("Escape");
  return invite;
}

test("a link shows one dump, and nothing about the rest or whose it is", async ({ app, page }) => {
  await app.withDumps("the one they may see", "a secret");
  await app.pickTheme("wax");
  await app.tab("timeline");
  await expect(app.lit).toContainText("the one they may see");
  await app.lit.getByRole("button", { name: "Share this dump" }).click();
  await app.sheet.getByRole("button", { name: "make a link" }).click();
  await expect(app.sheet).toContainText("anyone with the link can see it");
  const link = await app.sheet.getByLabel("The link").inputValue();
  expect(link).toMatch(/\/#see=\w{24}$/);

  const other = await page.context().newPage();
  await other.goto(link);
  await expect(other.getByText("the one they may see")).toBeVisible();
  await expect(other.locator(".dz")).toHaveClass(/waxy/);
  await expect(other.getByText("a secret")).toHaveCount(0);
  await expect(other.getByText(/^mia/i)).toHaveCount(0);
  for (const name of ["Menu", "Search", "Edit", "Delete", "Like", "timeline", "Share this dump", "keep a copy"])
    await expect(other.getByRole("button", { name, exact: true })).toHaveCount(0);
  await other.keyboard.press("Control+k");
  await expect(other.getByRole("dialog")).toHaveCount(0);
  await other.getByText("the one they may see").click();
  await expect(other.locator("textarea")).toHaveCount(0);

  await app.sheet.getByRole("button", { name: "turn the link off" }).click();
  await app.sheet.getByRole("button", { name: "keep it" }).click();
  await expect(app.sheet.getByLabel("The link")).toHaveValue(link);
  await app.sheet.getByRole("button", { name: "turn the link off" }).click();
  await app.sheet.getByRole("button", { name: "turn it off" }).click();
  await expect(app.sheet).toContainText("share this dump");
  await other.reload();
  await expect(other.getByText("nothing to see here.")).toBeVisible();
  await expect(other.getByText("the one they may see")).toHaveCount(0);
  await other.getByRole("button", { name: "write your own" }).click();
  await expect(other.getByRole("navigation", { name: "Views" })).toBeVisible();
});

test("an invite lets one person in, who only sees that folder", async ({ app, page }) => {
  const invite = await invited(app, page);
  await signOut(app);
  await page.goto(invite);
  await expect(app.sheet).toContainText("wants to dump together with you");
  expect(page.url()).not.toContain("join");
  await app.sheet.getByRole("button", { name: "join" }).click();
  // no account yet: that first, and then in
  await app.signUp("sara@example.com");
  await expect(app.sheet).toContainText("everyone here sees every dump in this folder.", { timeout: 15_000 });
  await expect(app.sheet).toContainText("sara");
  await page.keyboard.press("Escape");
  await expect(app.lit).toContainText("ours to share");
  await expect(page.getByText("only for me")).toHaveCount(0);

  // the face on a dump leads to who that is here, and from there to what they wrote
  await app.lit.getByRole("button", { name: "mia's profile" }).click();
  await expect(app.sheet).toContainText("1 dump in evenings");
  await expect(app.sheet).toContainText("made this folder");
  await expect(app.sheet.getByRole("button", { name: "change your name or photo" })).toHaveCount(0);
  await app.sheet.getByRole("button", { name: "everyone in evenings" }).click();
  await app.sheet.getByRole("button", { name: /^sara \(you\)/ }).click();
  await expect(app.sheet).toContainText("nothing yet");
  await expect(app.sheet.getByRole("button", { name: "change your name or photo" })).toBeVisible();
  await app.sheet.getByRole("button", { name: "everyone in evenings" }).click();
  await app.sheet.getByRole("button", { name: /^mia/ }).click();
  await app.sheet.getByRole("button", { name: /ours to share/ }).click();
  await expect(app.sheet).toHaveCount(0);
  await expect(app.lit).toContainText("ours to share");

  // somebody else's: to read and to copy, not to change
  await expect(app.lit.getByRole("button", { name: "Edit" })).toHaveCount(0);
  await expect(app.lit.getByRole("button", { name: "Delete" })).toHaveCount(0);
  await app.lit.getByText("ours to share").click();
  await expect(app.lit.locator("textarea")).toHaveCount(0);
  await app.lit.getByRole("button", { name: "keep a copy" }).click();
  await expect(page.getByText("it's in your own dumps now.")).toBeVisible();
  await expect.poll(async () => (await app.stored()).dumps.length).toBe(3);

  // the same invite again, for someone else
  await signOut(app);
  await page.goto(invite);
  await expect(page.getByText("this invite was used, or is older than a day.")).toBeVisible();
  await expect(app.sheet).toHaveCount(0);
});

test("a folder that stops being shared leaves two days to keep a copy", async ({ app, page }) => {
  const invite = await invited(app, page);
  await signOut(app);
  await page.goto(invite);
  await app.sheet.getByRole("button", { name: "join" }).click();
  await app.signUp("sara@example.com");
  await expect(app.sheet).toContainText("everyone here sees", { timeout: 15_000 });
  await page.keyboard.press("Escape");
  await signOut(app);

  await signIn(app, page, "mia@example.com");
  await app.filters.getByRole("button", { name: /^evenings/ }).click();
  await app.filters.getByRole("button", { name: "Who is in evenings" }).click();
  await app.sheet.getByRole("button", { name: "stop sharing this folder" }).click();
  await expect(app.sheet).toContainText("48 more hours");
  await app.sheet.getByRole("button", { name: "stop sharing", exact: true }).click();
  await expect(app.sheet).toContainText("stops being shared in 48 hours");
  await page.keyboard.press("Escape");
  await signOut(app);

  await signIn(app, page, "sara@example.com");
  await expect(app.sheet).toContainText("evenings stops being shared", { timeout: 15_000 });
  await app.sheet.getByRole("button", { name: "open the folder" }).click();
  await expect(app.lit).toContainText("ours to share");

  // said once, and over when the time is
  await page.reload();
  await app.tab("timeline");
  await expect(app.filters.getByRole("button", { name: /^evenings/ })).toBeVisible();
  await page.waitForTimeout(1500);
  await expect(app.sheet).toHaveCount(0);
  await page.evaluate(() => {
    const table = JSON.parse(localStorage.getItem("dumpster:local-shared")!);
    table.closing[0].at = Date.now() - 1000;
    localStorage.setItem("dumpster:local-shared", JSON.stringify(table));
  });
  await page.reload();
  await app.tab("timeline");
  await expect(app.lit.or(page.locator(".emptyState"))).toBeVisible();
  await expect(app.filters.getByRole("button", { name: /^evenings/ })).toHaveCount(0);
  await expect(page.getByText("ours to share")).toHaveCount(0);
});

test("more than three others in a folder: three faces and a number", async ({ app, page }) => {
  await invited(app, page);
  const faces = app.filters.getByRole("button", { name: "Who is in evenings" });
  const withOthers = async (count: number) => {
    await page.evaluate((count) => {
      const { invites } = JSON.parse(localStorage.getItem("dumpster:local-shared")!);
      const { owner, folder } = invites[0];
      const members = Array.from({ length: count }, (_, k) => ({ owner, folder, uid: `local-${k}@example.com` }));
      localStorage.setItem("dumpster:local-shared", JSON.stringify({ links: [], invites, members, closing: [] }));
    }, count);
    await page.reload();
    await app.tab("timeline");
    await app.filters.getByRole("button", { name: /^evenings/ }).click();
  };
  await withOthers(3);
  await expect(faces.locator(".postFace")).toHaveCount(3);
  await expect(faces).not.toContainText("+");
  await withOthers(5);
  await expect(faces.locator(".postFace")).toHaveCount(4);
  await expect(faces).toContainText("+2");
  await faces.click();
  await expect(app.sheet.getByRole("listitem")).toHaveCount(6);
});
