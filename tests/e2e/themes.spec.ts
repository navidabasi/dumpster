import { expect, picture, test } from "./app";

const PAGES = ["in the light", "daylight", "prints", "daylight prints"];
const GLOWING = ["spotlight", "lights on", "wax", "landfill"];

test("the menu has the eight themes, and stays open while you try them", async ({ app, page }) => {
  await app.open();
  await app.openMenu();
  const themes = app.sheet.getByRole("group", { name: "theme" }).getByRole("button");
  const names = await themes.evaluateAll((all) => all.map((node) => node.getAttribute("aria-label")));
  expect(names).toEqual([...PAGES, ...GLOWING]);
  await themes.nth(6).click();
  await expect(page.locator(".blob.write")).toBeVisible();
  await themes.nth(0).click();
  await expect(themes.nth(0)).toHaveAttribute("aria-pressed", "true");
  await expect(app.sheet).toContainText("in the light");

  // a mouse can pull it down too, from anywhere on it
  const row = (await app.sheet.getByRole("button", { name: "favorites" }).boundingBox())!;
  await page.mouse.move(row.x + 100, row.y + 20);
  await page.mouse.down();
  await page.mouse.move(row.x + 100, row.y + 300, { steps: 6 });
  await page.mouse.up();
  await expect(app.sheet).toHaveCount(0);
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

    await expect(app.lit).toContainText(`written in ${theme}`, { timeout: 20_000 });
    await app.still();
    await app.lit.getByRole("button", { name: "Add to favorites" }).click();
    await expect(app.lit.getByRole("button", { name: "Remove from favorites" })).toBeVisible();
    await page.keyboard.press("ArrowDown");
    await expect(app.lit).toContainText("the one before");
    await app.still();
    await app.lit.getByText("the one before").click();
    const words = app.lit.getByRole("textbox", { name: "Edit this dump" });
    await words.fill("changed here");
    // folders and dates come from the row under it, and the way back is right there
    await app.lit.getByRole("button", { name: "Put it in a folder" }).click();
    await expect(app.sheet).toContainText("no folders yet.");
    await page.keyboard.press("Escape");
    await expect(app.sheet).toHaveCount(0);
    await expect(words).toHaveValue("changed here");
    await app.lit.getByRole("button", { name: "dump it." }).click();
    await expect(app.lit).toContainText("changed here");
    await app.lit.getByLabel("Put photos in this dump").setInputFiles([picture("two.png"), picture("three.png")]);
    await expect(app.lit.getByRole("button", { name: /^Open photo/ })).toHaveCount(2);

    // while editing, each photo has a way out and there is room for more
    await app.lit.getByText("changed here").click();
    await expect(app.lit.locator(".strip")).toContainText("2 of 5");
    await app.lit.getByRole("button", { name: "Delete photo 2" }).click();
    await app.sheet.getByRole("button", { name: "keep it" }).click();
    await expect(app.sheet).toHaveCount(0);
    await app.lit.getByRole("button", { name: "Delete photo 2" }).click();
    await app.sheet.getByRole("button", { name: "delete", exact: true }).click();
    await expect(app.lit.locator(".strip")).toContainText("1 of 5");
    await expect(page.getByRole("dialog", { name: "Photos in this dump" })).toHaveCount(0);
    await app.lit.getByRole("button", { name: "Stop editing" }).click();

    // the face in the corner opens the profile
    await page.locator("header").getByRole("button", { name: "Your profile" }).click();
    await expect(page.getByRole("dialog", { name: "profile" })).toBeVisible();
    await page.keyboard.press("Escape");

    await app.tab("month");
    const today = new Date();
    if (pages) {
      await expect(page.locator(".gridCard")).toHaveCount(3);
    } else {
      await expect(page.locator(".mname")).toHaveText(today.toLocaleDateString("en", { month: "long" }).toLowerCase());
      await expect(page.locator(".day0[aria-pressed=true]")).toHaveAccessibleName(/3 dumps$/);
      await page.getByRole("button", { name: "Open this dump" }).click();
      await expect(app.lit).toContainText(`written in ${theme}`);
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
    await app.openMenu();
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
  await app.tabs.getByRole("button", { name: "timeline" }).click();
  await expect(app.lit).toContainText("calm");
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
  await expect(page.locator(".dug")).toContainText("the very first");
  await app.sheet.getByRole("button", { name: "daylight", exact: true }).click();
  await expect(page.locator(".shell.day")).toBeVisible();
  await app.sheet.getByRole("button", { name: "keep this one" }).click();

  await expect(app.sheet).toHaveAccessibleName("Menu");
  await expect(app.sheet).toContainText("your theme lives here.");
  await page.keyboard.press("Escape");

  await page.reload();
  await expect(app.lit.or(app.box).first()).toBeVisible();
  await page.waitForTimeout(1500);
  await expect(app.sheet).toHaveCount(0);
  await expect(page.locator(".shell.day")).toBeVisible();
});
