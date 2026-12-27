import type { Locator, Page } from "@playwright/test";
import { expect, picture, test } from "./app";

test("the menu rises from the bottom edge and sinks back", async ({ app, page }) => {
  await app.withDumps("on the phone", "and another");
  const card = page.locator(".riseIn");
  await expect(card).toBeHidden();
  await page.getByRole("button", { name: "Menu", exact: true }).tap();
  await expect(card).toBeInViewport({ ratio: 0.99 });
  await expect(card.getByRole("group", { name: "theme" }).getByRole("button")).toHaveCount(8);
  await page.locator(".riseShade").tap({ position: { x: 10, y: 100 } });
  await expect(card).toBeHidden();

  await app.tab("month");
  await expect(page.locator(".gridCard")).toHaveCount(2);
  await app.tab("timeline");
  await expect(app.lit).toContainText("on the phone");
  await page.getByRole("button", { name: "Menu", exact: true }).tap();
  await page.keyboard.press("Escape");
  await expect(card).toBeHidden();
});

test("signing up comes up over the composer and goes back down", async ({ app, page }) => {
  await app.open();
  await app.box.fill("from my pocket");
  await app.dumpButton.tap();
  await expect(app.gate).toBeInViewport({ ratio: 0.99 });
  await page.getByRole("button", { name: "Back to your dump" }).tap();
  await expect(app.gate).toHaveCount(0);
  await expect(app.box).toHaveValue("from my pocket");
  await app.dumpButton.tap();
  await app.signUp();
  await expect(app.lit).toContainText("from my pocket", { timeout: 15_000 });
});

for (const theme of ["in the light", "spotlight", "wax", "landfill"]) {
  test(`${theme}: writing goes on into the timeline, and the tabs never move`, async ({ app, page }) => {
    test.slow();
    const long = Array.from({ length: 90 }, (_, k) => `line ${k} of something that would not stop.`).join(" ");
    await app.withDumps("the newest", long, "the oldest");
    await app.pickTheme(theme);
    const at = () => app.tabs.evaluate((node) => JSON.stringify(node.getBoundingClientRect()));
    const home = await at();
    const down = () => page.locator("[data-scroll]").evaluate((node) => node.scrollTop);
    const pressed = app.tabs.locator("[aria-pressed=true]");
    await expect(pressed).toHaveText("write");

    // the page is under the finger the whole way, and only the page
    const touch = await page.context().newCDPSession(page);
    const send = (type: "touchStart" | "touchMove" | "touchEnd", y?: number) =>
      touch.send("Input.dispatchTouchEvent", { type, touchPoints: y === undefined ? [] : [{ x: 190, y }] });
    const swipe = async () => {
      await send("touchStart", 620);
      for (let y = 600; y >= 200; y -= 40) {
        await send("touchMove", y);
        expect(await at()).toBe(home);
        await page.waitForTimeout(8); // as fast as a thumb can be, not faster
      }
      await send("touchEnd");
      await page.waitForTimeout(900);
      expect(await at()).toBe(home);
    };
    await swipe();
    expect(await down()).toBeGreaterThan(150);
    await expect(app.lit).toContainText("the newest");
    await expect(pressed).toHaveText("timeline");

    // all of a long dump is there, without a box of its own to scroll in
    await page.keyboard.press("ArrowDown");
    await expect(app.lit).toContainText("line 0 of something");
    await page.waitForTimeout(900);
    const before = await down();
    await swipe();
    expect(await down()).toBeGreaterThan(before + 150);
    await expect(app.lit).toContainText("line 89 of something");

    await app.tabs.getByRole("button", { name: "write" }).tap();
    await expect(app.box).toBeInViewport({ ratio: 0.9 });
    await expect.poll(down).toBe(0);
    expect(await at()).toBe(home);
  });
}

test("the tabs fill the bottom edge before and after signing up", async ({ app, page }) => {
  await app.open();
  const bar = () => app.tabs.evaluate((node) => node.getBoundingClientRect().toJSON());
  for (const theme of ["in the light", "wax", "landfill"]) {
    await app.pickTheme(theme);
    expect(await bar(), theme).toMatchObject({ left: 0, right: 390, bottom: 844 });
  }
  await page.getByRole("button", { name: "sign up" }).first().click();
  await app.signUp();
  expect(await bar()).toMatchObject({ left: 0, right: 390, bottom: 844 });
});

test("the page goes back to its place when the keyboard leaves", async ({ app, page }) => {
  await app.withDumps("one");
  await app.pickTheme("wax");
  const top = () => app.tabs.evaluate((node) => node.getBoundingClientRect().top);
  const home = await top();
  await app.box.tap();
  // what an iPhone does to show the box above its keyboard
  await page.evaluate(() => {
    document.documentElement.style.height = "calc(100% + 60px)";
    window.scrollTo(0, 60);
  });
  expect(await top()).toBe(home - 60);
  await app.box.blur();
  await expect.poll(top).toBe(home);
});

test("nothing is wider than the screen", async ({ app, page }) => {
  test.slow();
  await app.withDumps("a", "b");
  for (const theme of ["in the light", "prints", "spotlight", "landfill"]) {
    await app.pickTheme(theme);
    for (const view of ["write", "timeline", "month"] as const) {
      await app.tab(view);
      const wide = await page.evaluate(() => [
        document.documentElement.scrollWidth,
        document.querySelector(".dz")?.scrollLeft,
      ]);
      expect(wide).toEqual([390, 0]);
    }
  }
});

/** One finger, down at the first point and up at the last, `ms` between them. */
async function drag(page: Page, points: [x: number, y: number][], ms: number): Promise<void> {
  const touch = await page.context().newCDPSession(page);
  const send = (type: "touchStart" | "touchMove" | "touchEnd", at?: [number, number]) =>
    touch.send("Input.dispatchTouchEvent", { type, touchPoints: at ? [{ x: at[0], y: at[1] }] : [] });
  await send("touchStart", points[0]);
  for (const point of points.slice(1)) {
    await page.waitForTimeout(ms);
    await send("touchMove", point);
  }
  await send("touchEnd");
  await touch.detach();
}

test("a card follows the finger: let go early and it stays, throw it down and it closes", async ({ app, page }) => {
  await app.withDumps("the newest", "the one before");
  await app.pickTheme("spotlight");
  await app.tab("timeline");
  await expect(app.lit).toContainText("the newest");
  const menu = page.locator(".riseIn");
  const top = () => menu.evaluate((node) => Math.round(node.getBoundingClientRect().top));
  const settled = async () => {
    await expect(menu).toBeInViewport({ ratio: 0.99 });
    await expect.poll(async () => (await top()) === (await top())).toBe(true);
  };

  await page.getByRole("button", { name: "Menu", exact: true }).tap();
  await settled();
  await page.waitForTimeout(700);
  const home = await top();
  // slowly, starting on a row, and not far: it springs back and the row is not pressed
  await drag(page, [[190, home + 200], [190, home + 215], [190, home + 240], [190, home + 260], [190, home + 262]], 60); // prettier-ignore
  await expect.poll(top).toBe(home);
  await expect(menu).toBeVisible();

  // a short, quick flick is enough; the timeline behind it stays where it was
  await drag(page, [[190, home + 200], [190, home + 215], [190, home + 250], [190, home + 300]], 12); // prettier-ignore
  await expect(menu).toBeHidden();
  await expect(app.lit).toContainText("the newest");

  // what it holds changes without it leaving the edge, and sideways goes through the faces instead
  await app.openMenu();
  await menu.getByRole("button", { name: "Your profile" }).tap();
  const faces = page.locator(".peeps");
  await expect(faces).toBeVisible();
  await page.waitForTimeout(700);
  const bottom = await menu.evaluate((node) => Math.round(node.getBoundingClientRect().bottom));
  expect(bottom).toBe(844);
  const { y } = (await faces.boundingBox())!;
  await drag(page, [[300, y + 40], [280, y + 40], [220, y + 41], [120, y + 42], [60, y + 42]], 20); // prettier-ignore
  await expect.poll(() => faces.evaluate((node) => node.scrollLeft)).toBeGreaterThan(60);
  await expect(menu).toBeVisible();
});

test("a list in a card scrolls, and pulls the card down once it is at its top", async ({ app, page }) => {
  await app.withDumps(...Array.from({ length: 25 }, (_, k) => `bread number ${k}`));
  await page.keyboard.press("Control+k");
  await app.sheet.getByLabel("Search dumps").fill("bread");
  const list = page.locator(".riseList");
  await expect(list.locator("mark")).toHaveCount(25);
  await page.waitForTimeout(700);
  const top = () => page.locator(".riseIn").evaluate((node) => Math.round(node.getBoundingClientRect().top));
  const home = await top();
  const down = () => list.evaluate((node) => node.scrollTop);
  await drag(page, [[190, 700], [190, 680], [190, 600], [190, 500], [190, 420]], 20); // prettier-ignore
  await expect.poll(down).toBeGreaterThan(100);
  expect(await top()).toBe(home);
  // a list that still coasts takes the finger for itself
  let before = -1;
  await expect.poll(async () => before === (before = await down()), { intervals: [200] }).toBe(true);
  await list.evaluate((node) => node.scrollTo({ top: 0, behavior: "instant" }));
  await drag(page, [[190, 420], [190, 440], [190, 520], [190, 640], [190, 760]], 20); // prettier-ignore
  await expect(app.sheet).toHaveCount(0);
});

for (const theme of ["prints", "wax"]) {
  test(`${theme}: a dump that is too tall scrolls, also with a finger on its photos`, async ({ app, page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await app.withDumps("the canal at dusk. the water was the colour of a peach. it went on and on. ".repeat(3));
    await app.pickTheme(theme);
    await app.tab("timeline");
    await app.lit.getByLabel("Put photos in this dump").setInputFiles([picture("one.png"), picture("two.png")]);
    const photo = app.lit.getByRole("button", { name: /^Open photo 1/ });
    await expect(photo).toBeVisible();
    await app.still();
    const last = app.lit.getByRole("button", { name: "Delete this dump" });
    const under = async () => {
      const [button, tabs] = [(await last.boundingBox())!, (await app.tabs.boundingBox())!];
      return Math.max(0, Math.round(button.y + button.height - tabs.y));
    };
    expect(await under()).toBeGreaterThan(0);
    const box = (await photo.boundingBox())!;
    const y = Math.min(box.y + box.height / 2, 480);
    const up = Array.from({ length: 9 }, (_, k): [number, number] => [box.x + 60, y - k * 30]);
    await drag(page, up, 20);
    await expect.poll(under).toBe(0);
    await page.waitForTimeout(800); // and it stays there
    expect(await under()).toBe(0);
  });
}

/** How much of these words can be seen: 1 is all of it, whatever they sit in included. */
const shown = (page: Page, words: string) =>
  page.getByText(words, { exact: true }).evaluate((node) => {
    let seen = 1;
    for (let at: Element | null = node; at; at = at.parentElement) seen *= Number(getComputedStyle(at).opacity);
    return seen;
  });

for (const theme of ["in the light", "prints", "spotlight", "wax", "landfill"]) {
  test(`${theme}: one dump at a time, and they follow the finger`, async ({ app, page }) => {
    await app.withDumps("bought oranges", "called my sister", "slept until noon");
    await app.pickTheme(theme);
    await app.tab("timeline");
    await app.still();
    await page.waitForTimeout(600);
    const [first, second] = ["bought oranges", "called my sister"];
    expect(await shown(page, first)).toBeGreaterThan(0.9);
    expect(await shown(page, second)).toBe(0);

    // the next one has the window to itself too, and is where this one was
    const place = async (words: string) => (await page.getByText(words, { exact: true }).boundingBox())!.y;
    const home = await place(first);
    const far = (await place(second)) - home;
    expect(far).toBeGreaterThan(400);

    const touch = await page.context().newCDPSession(page);
    const finger = (type: "touchStart" | "touchMove" | "touchEnd", y?: number) =>
      touch.send("Input.dispatchTouchEvent", { type, touchPoints: y === undefined ? [] : [{ x: 200, y }] });
    await finger("touchStart", 700);
    for (let y = 700; y > 700 - far * 0.55; y -= 12) {
      await finger("touchMove", y);
      await page.waitForTimeout(12);
    }
    // held halfway: one is leaving while the other comes in
    await page.waitForTimeout(500);
    for (const words of [first, second]) {
      expect(await shown(page, words)).toBeGreaterThan(0.1);
      expect(await shown(page, words)).toBeLessThan(0.9);
    }
    await finger("touchEnd");
    await expect(app.lit).toContainText(second);
    await expect.poll(() => shown(page, second)).toBeGreaterThan(0.9);
    await expect.poll(async () => Math.abs((await place(second)) - home)).toBeLessThan(3);
    expect(await shown(page, first)).toBe(0);
  });
}

test("prints: photos have the same window as words, also while editing", async ({ app, page }) => {
  await app.withDumps("only words", "with a photo");
  await app.pickTheme("prints");
  await app.tab("timeline");
  await app.still();
  const height = async (inside: string) => (await app.lit.locator(inside).boundingBox())!.height;
  // the card with only words lies a little crooked, which adds a pixel or two
  const words = await height(".entryBody");

  await page.keyboard.press("ArrowDown");
  await expect(app.lit).toContainText("with a photo");
  await app.lit.getByLabel("Put photos in this dump").setInputFiles([picture("one.png")]);
  await expect(app.lit.locator(".reel img")).toBeVisible();
  await app.still();
  expect(Math.abs((await height(".reel")) - words)).toBeLessThan(4);
  expect(await height(".reel img")).toBe(await height(".reel"));
  await app.lit.getByText("with a photo").tap();
  await expect(app.lit.getByRole("textbox", { name: "Edit this dump" })).toBeVisible();
  expect(Math.abs((await height(".reel")) - words)).toBeLessThan(4);
});

/** Where the words begin: some boxes have room above them, and the box for editing has none. */
const wordsTop = (box: Locator) =>
  box.evaluate((node) => node.getBoundingClientRect().top + parseFloat(getComputedStyle(node).paddingTop));

for (const theme of ["in the light", "prints", "wax", "landfill"]) {
  test(`${theme}: the words stay where they are when a tap turns them into a box`, async ({ app, page }) => {
    await app.withDumps("the canal at dusk");
    await app.pickTheme(theme);
    await app.tab("timeline");
    await app.lit.getByLabel("Put photos in this dump").setInputFiles([picture("one.png"), picture("two.png")]);
    await expect(app.lit.getByRole("button", { name: /^Open photo/ })).toHaveCount(2);
    await app.still();
    await page.waitForTimeout(600);
    const words = app.lit.getByText("the canal at dusk");
    const before = await wordsTop(words);
    await words.tap();
    const box = app.lit.getByRole("textbox", { name: "Edit this dump" });
    await expect(box).toBeVisible();
    await page.waitForTimeout(600);
    expect(Math.abs((await wordsTop(box)) - before)).toBeLessThan(3);
  });
}

test("the name is never under anything, and the dump button is above the tabs", async ({ app, page }) => {
  test.slow();
  await page.setViewportSize({ width: 375, height: 667 });
  await app.withDumps("one");
  /** Where the drawn letters end, which is further down than their box says. */
  const letters = (logo: string) =>
    page.locator(logo).evaluate((node) => {
      const range = document.createRange();
      range.selectNodeContents(node);
      const box = range.getBoundingClientRect();
      const pen = document.createElement("canvas").getContext("2d")!;
      const { fontWeight, fontSize, fontFamily } = getComputedStyle(node);
      pen.font = `${fontWeight} ${fontSize} ${fontFamily}`;
      const ink = pen.measureText(node.textContent!);
      const line = box.top + (box.height + ink.fontBoundingBoxAscent - ink.fontBoundingBoxDescent) / 2;
      return line + ink.actualBoundingBoxDescent;
    });
  const top = (what: string) =>
    page
      .locator(what)
      .first()
      .evaluate((node) => node.getBoundingClientRect().top);
  for (const theme of ["prints", "spotlight", "lights on", "wax", "landfill"]) {
    await app.pickTheme(theme);
    await app.tab("write");
    await page.waitForTimeout(900);
    const { y, height } = (await app.dumpButton.boundingBox())!;
    expect(y + height, theme).toBeLessThanOrEqual(await top(".tabs button"));
    if (theme === "prints") continue;
    expect(await letters(".logo.big"), theme).toBeLessThan(await top(".blob.write"));
    await app.tabs.getByRole("button", { name: "timeline" }).tap();
    await page.waitForTimeout(900);
    expect(await letters(".logo.small"), theme).toBeLessThan(await top(".sift button"));
  }
});

test("a liked heart has nothing behind it", async ({ app }) => {
  await app.open();
  const heart = app.page.locator(".heartKey").first();
  await heart.tap();
  await expect(heart).toHaveAttribute("aria-pressed", "true");
  await expect(heart).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
});

test("faces are round: a tall photo is cropped, and a drawn one can be picked instead", async ({ app, page }) => {
  await app.withDumps("mine");
  const tall = await page.evaluate(async () => {
    const canvas = Object.assign(document.createElement("canvas"), { width: 300, height: 700 });
    canvas.getContext("2d")!.fillRect(0, 0, 300, 700);
    return canvas.toDataURL("image/png").split(",")[1];
  });
  const round = async (where: string) => {
    const box = (await page.locator(where).locator("visible=true").first().boundingBox())!;
    expect(Math.abs(box.width - box.height), where).toBeLessThan(1.5);
  };
  for (const theme of ["wax", "in the light"]) {
    await app.pickTheme(theme);
    await app.menu("Your profile");
    await app.sheet.getByLabel("Change your photo").setInputFiles({
      name: "tall.png",
      mimeType: "image/png",
      buffer: Buffer.from(tall, "base64"),
    });
    await round(".faceRow .facePic");
    await app.sheet.getByRole("button", { name: "save" }).click();
    await expect(app.sheet).toHaveCount(0);
    await page.getByRole("button", { name: "Menu", exact: true }).tap();
    await expect(page.locator(".rise.open .riseFace .facePic")).toBeVisible();
    await round(".rise.open .riseFace .facePic");
    await page.keyboard.press("Escape");
  }

  await app.menu("Your profile");
  const drawn = app.sheet.getByRole("button", { name: /^Drawn face/ });
  await expect(drawn).toHaveCount(48);
  const there = () =>
    drawn.locator("img").evaluateAll((all) => all.every((img) => (img as HTMLImageElement).naturalWidth));
  await expect.poll(there).toBe(true);
  await drawn.last().tap();
  await expect(drawn.last()).toHaveAttribute("aria-pressed", "true");
  await app.sheet.getByRole("button", { name: "save" }).click();
  await expect(app.sheet).toHaveCount(0);
  expect((await app.stored()).files).toEqual([expect.stringMatching(/avatar.*\.webp$/)]);
});

test("from an iPhone's home screen the page takes back the strip under it", async ({ app, page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "standalone", { value: true });
    Object.defineProperty(screen, "width", { get: () => innerWidth });
    Object.defineProperty(screen, "height", { value: 844 });
  });
  await app.withDumps("one", "two", "three", "four", "five");
  await app.tab("timeline");
  await page.waitForTimeout(1500);
  const short = page.locator("html[data-short]");
  await expect(short).toHaveCount(0);
  const scrolled = () => page.locator("[data-scroll]").evaluate((node) => node.scrollTop);
  expect(await scrolled()).toBeGreaterThan(100);

  await page.evaluate(() => {
    const root = document.querySelector<HTMLElement>(".dz")!;
    new MutationObserver(() => (document.title += "!")).observe(root, { attributeFilter: ["style"] });
  });
  await page.setViewportSize({ width: 390, height: 782 }); // no phone here to measure again, so it stays short
  await expect(short).toHaveCount(1);
  await expect(page).toHaveTitle(/!/);
  expect(await scrolled()).toBeGreaterThan(100);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(short).toHaveCount(0);
});

test("two fingers enlarge a photo, and never the page", async ({ app, page }) => {
  await app.withDumps("no photos");
  await page.getByLabel("Add photos").setInputFiles(picture("one.png"));
  await app.dump("one photo");
  await expect(app.lit).toContainText("one photo", { timeout: 15_000 });
  const cdp = await page.context().newCDPSession(page);
  const spread = async () => {
    const { width, height } = page.viewportSize()!;
    const at = (gap: number) => [-gap, gap].map((d, id) => ({ x: width / 2 + d, y: height * 0.42, id }));
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: at(30) });
    for (let gap = 40; gap <= 120; gap += 10)
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: at(gap) });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await page.waitForTimeout(400);
  };
  const pageZoom = () => page.evaluate(() => window.visualViewport!.scale);

  await spread();
  expect(await pageZoom()).toBe(1);
  await expect(page.getByRole("dialog", { name: "Photos in this dump" })).toHaveCount(0);

  await app.lit.getByRole("button", { name: "Open photo 1 of 1" }).click();
  const photo = page.locator(".vp.main img").first();
  await expect(photo).toBeVisible();
  await page.waitForTimeout(900);
  const width = async () => (await photo.boundingBox())!.width;
  const before = await width();
  await spread();
  expect(await width()).toBeGreaterThan(before * 1.5);
  expect(await pageZoom()).toBe(1);
});
