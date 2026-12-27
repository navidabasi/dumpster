import type { Page } from "@playwright/test";
import { expect, picture, test } from "./app";

/**
 * An iPhone cuts handwriting off at the edge of its box while something moves, which no computer does. So
 * this measures whether the ink fits: for the words on screen, and for the widest ones they could be.
 */
async function cutOff(page: Page): Promise<string[]> {
  await page.evaluate(() => document.fonts.ready);
  return page.evaluate(() => {
    const first = (fonts: string) => fonts.split(",")[0].replace(/["']/g, "").trim();
    const family = first(getComputedStyle(document.documentElement).getPropertyValue("--script"));
    const ink = document.createElement("canvas").getContext("2d")!;
    const written = [...document.querySelectorAll<HTMLElement>("body *")].filter(
      (el) =>
        [...el.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.textContent!.trim()) &&
        first(getComputedStyle(el).fontFamily) === family &&
        el.offsetWidth > 0,
    );
    if (!written.length) return ["nothing handwritten here"];
    return written.flatMap((el) => {
      const style = getComputedStyle(el);
      const px = (value: string) => parseFloat(value) || 0;
      ink.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      ink.letterSpacing = style.letterSpacing === "normal" ? "0px" : style.letterSpacing;
      const text = el.textContent!;
      const all = text === "dumpster." ? [text] : [text, "jan 1", "oct 17", "january", "august", "hey, Jeff."];
      return all.flatMap((words) => {
        const size = ink.measureText(words);
        // where the letters stand in their line
        const own = size.fontBoundingBoxAscent + size.fontBoundingBoxDescent;
        const tall = style.lineHeight === "normal" ? own : px(style.lineHeight);
        const above = (tall - own) / 2;
        const line = above + size.fontBoundingBoxAscent;
        const missing = {
          left: size.actualBoundingBoxLeft - px(style.paddingLeft),
          right: size.actualBoundingBoxRight - size.width - px(style.paddingRight),
          top: size.actualBoundingBoxAscent - line - px(style.paddingTop),
          bottom: size.actualBoundingBoxDescent - (tall - line) - px(style.paddingBottom),
        };
        return Object.entries(missing)
          .filter(([, by]) => by > 0.5)
          .map(([side, by]) => `${el.className || el.tagName} "${words}": ${Math.round(by)}px at the ${side}`);
      });
    });
  });
}

for (const theme of ["in the light", "prints", "wax", "landfill"]) {
  test(`${theme}: no handwriting reaches out of its box`, async ({ app, page }) => {
    test.slow();
    await app.withDumps("the one before");
    await app.pickTheme(theme);
    await app.box.fill("with a photo");
    await page.getByLabel("Add photos").setInputFiles([picture("one.png")]);
    expect(await cutOff(page)).toEqual([]);

    await app.dumpButton.click();
    await expect(app.lit).toContainText("with a photo", { timeout: 20_000 });
    await app.still();
    expect(await cutOff(page)).toEqual([]);

    await app.lit.locator(".snap, .reelBox button").first().click();
    await expect(page.locator(".vcap").first()).toBeVisible();
    expect(await cutOff(page)).toEqual([]);
    await page.keyboard.press("Escape");

    await app.tab("month");
    await app.still();
    expect(await cutOff(page)).toEqual([]);
  });
}
