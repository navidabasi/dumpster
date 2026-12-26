import type { Page } from "@playwright/test";
import { expect, test } from "./app";

const THEMES = ["in the light", "daylight", "prints", "daylight prints", "spotlight", "lights on", "wax", "landfill"];

/** How far the page and the app are scrolled, after trying to push both. Only the parts inside may scroll. */
const pushed = (page: Page) =>
  page.evaluate(() => {
    const parts = [document.documentElement, document.body, document.querySelector(".dz")!];
    for (const part of parts) part.scrollBy({ left: 200, behavior: "instant" });
    document.querySelector(".riseRow")?.scrollIntoView({ behavior: "instant", inline: "center", block: "nearest" });
    document.querySelector(".dz")!.scrollBy({ top: 200, behavior: "instant" });
    return parts.flatMap((part) => [part.scrollLeft, part.scrollTop]);
  });

const STILL = [0, 0, 0, 0, 0, 0];

for (const theme of THEMES) {
  test(`${theme}: the page itself never moves`, async ({ app, page }) => {
    test.slow();
    await app.withDumps("one", "two", "three");
    await app.pickTheme(theme);
    for (const view of ["write", "timeline", "month", "timeline", "write"] as const) {
      await app.tab(view);
      await page.waitForTimeout(700);
      expect(await pushed(page), view).toEqual(STILL);
      // walking through everything with the keyboard focuses each thing in turn
      for (let k = 0; k < 14; k++) await page.keyboard.press("Tab");
      expect(await pushed(page), `${view}, after tabbing`).toEqual(STILL);
    }
    for (const open of [
      () => page.keyboard.press("Control+k"),
      () => app.menu("folders"),
      () => app.menu("Your profile"),
    ]) {
      await open();
      await expect(app.sheet).toBeVisible();
      expect(await pushed(page)).toEqual(STILL);
      await page.keyboard.press("Escape");
      await expect(app.sheet).toHaveCount(0);
    }
  });
}

test("the sign-up page does not move it either", async ({ app, page }) => {
  await app.open();
  await app.dump("hold still");
  await app.gate.getByLabel("Email").focus();
  expect(await pushed(page)).toEqual(STILL);
  await app.signUp();
  expect(await pushed(page)).toEqual(STILL);
});
