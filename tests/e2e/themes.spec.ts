import { expect, picture, test } from "./app";

const PAGES = ["in the light", "daylight", "prints", "daylight prints"];
const GLOWING = ["spotlight", "lights on", "wax", "landfill"];

test("the picker lists the eight themes, and there is no light mode anywhere else", async ({ app, page }) => {
  await app.open();
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await expect(page.locator(".menuPanel")).not.toContainText(/mode|theme/);
  await page.locator(".menuPanel").getByRole("button", { name: "Change the theme" }).click();
  await expect(page.locator(".themePick")).toHaveText([
    "in the light",
    "daylight",
    "prints",
    "daylight prints",
    "spotlight",
    "lights on",
    "wax",
    "landfill",
  ]);
});

for (const theme of [...PAGES, ...GLOWING]) {
  test(`${theme}: write, dump, timeline and month work, and it is remembered`, async ({ app, page }) => {
    test.slow(); // the wax is drawn without a graphics card here
    const pages = PAGES.includes(theme);
    await app.withDumps("the one before", "the first one");
    await app.pickTheme(theme);
    await app.box.fill(`written in ${theme}`);
    await page.getByLabel("Add photos").setInputFiles([picture("one.png")]);
    await app.dumpButton.click();

    if (pages) {
      await expect(app.lit).toContainText(`written in ${theme}`, { timeout: 20_000 });
    } else {
      await expect(page.locator(".pool, .lay").first()).toContainText(`written in ${theme}`, { timeout: 20_000 });
      await page.locator(".tabs").getByRole("button", { name: "timeline" }).click();
      const open = page.locator(".tl article, .dug");
      await expect(open).toContainText(`written in ${theme}`);
      await open.getByRole("button", { name: "Add to favorites" }).click();
      await expect(open.getByRole("button", { name: "Remove from favorites" })).toBeVisible();
      await page.keyboard.press("ArrowDown");
      await expect(open).toContainText("the one before");
      await open.getByRole("button", { name: "Edit this dump" }).click();
      await open.getByRole("textbox", { name: "Edit this dump" }).fill("changed here");
      await open.getByRole("button", { name: "dump it." }).click();
      await expect(open).toContainText("changed here");
    }

    await app.menu("calendar");
    const today = new Date();
    if (pages) {
      await expect(page.locator(".gridCard")).toHaveCount(3);
    } else {
      await expect(page.locator(".mname")).toHaveText(today.toLocaleDateString("en", { month: "long" }).toLowerCase());
      await expect(page.locator(".day0[aria-pressed=true]")).toHaveAccessibleName(/3 dumps$/);
      await page.getByRole("button", { name: "Open this dump" }).click();
      await expect(page.locator(".tl article, .dug")).toContainText(`written in ${theme}`);
    }

    // no other theme shows up on the way in
    const seen: string[] = [];
    await page.exposeFunction("seen", (name: string) => seen.push(name));
    await page.addInitScript(() => {
      const look = () => {
        const root = document.querySelector(".dz");
        const shown = root && getComputedStyle(root).visibility === "visible" && document.body;
        const print = document.querySelector(".skPrint") ? " print" : "";
        if (shown)
          void (window as unknown as { seen(name: string): void }).seen(getComputedStyle(root).backgroundColor + print);
        requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    });
    await page.reload();
    await expect(page.locator(".accountAvatar, .face").first()).toBeVisible();
    await page.waitForTimeout(600);
    expect(new Set(seen).size).toBe(1);
    await page.getByRole("button", { name: "Menu", exact: true }).click();
    await page.locator(".menuTop .key:visible, .rise.open .riseKeys .key:visible").first().click();
    await expect(app.sheet.getByRole("button", { name: theme, exact: true })).toHaveAttribute("aria-pressed", "true");
  });
}

test("the theme goes along with the account", async ({ app, page }) => {
  await app.withDumps("hello");
  await app.pickTheme("daylight prints");
  await app.menu("sign out");
  await expect(page.locator(".topBar").getByRole("button", { name: "sign up" })).toBeVisible();
  await app.pickTheme("in the light");
  await page.locator(".topBar").getByRole("button", { name: "sign up" }).click();
  await app.gate.getByRole("button", { name: "sign in" }).click();
  await app.gate.getByLabel("Email").fill("mia@example.com");
  await app.gate.getByLabel("Password", { exact: true }).fill("a long password");
  await page.keyboard.press("Enter");
  await expect(app.gate).toBeHidden({ timeout: 15_000 });
  await expect(page.locator(".shell.skPrint.day")).toBeVisible();
});

test("without motion everything still works", async ({ app, page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await app.open();
  await app.dump("calm");
  await app.signUp();
  await expect(app.lit).toContainText("calm");
  await app.keepTheme();
  await app.pickTheme("landfill");
  await page.locator(".tabs").getByRole("button", { name: "timeline" }).click();
  await expect(page.locator(".dug")).toContainText("calm");
});

test("new people pick a theme after their first dump, and see where to find it again", async ({ app, page }) => {
  await app.open();
  await app.dump("the very first");
  await app.signUp();
  await expect(app.lit).toContainText("the very first", { timeout: 15_000 });
  await expect(app.sheet).toHaveAccessibleName("pick a theme");

  // the tab closes before they chose: they are asked again, and it is the page above that changes
  await page.reload();
  await expect(app.sheet).toHaveAccessibleName("pick a theme");
  await app.sheet.getByRole("button", { name: "landfill" }).click();
  await expect(page.getByRole("button", { name: "the very first" })).toBeVisible();
  await app.sheet.getByRole("button", { name: "daylight", exact: true }).click();
  await expect(page.locator(".shell.day")).toBeVisible();
  await app.sheet.getByRole("button", { name: "keep this one" }).click();

  await expect(page.locator(".menuPanel")).toContainText("your theme lives up here.");
  const key = page.locator(".menuPanel").getByRole("button", { name: "Change the theme" });
  await expect(key).toBeFocused();
  await key.click();
  await expect(app.sheet.getByRole("button", { name: "Close" })).toBeVisible();
  await page.keyboard.press("Escape");

  await page.reload();
  await expect(app.lit.or(app.box).first()).toBeVisible();
  await page.waitForTimeout(1500);
  await expect(app.sheet).toHaveCount(0);
  await expect(page.locator(".shell.day")).toBeVisible();
});
