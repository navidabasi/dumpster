import type { Page } from "@playwright/test";
import { type App, expect, picture, test } from "./app";

const html = "html";
const tab = (page: Page, name: "بنویس" | "خط زمان" | "ماه") =>
  page.locator(".tabs").getByRole("button", { name, exact: true });

async function inPersian(app: App, page: Page): Promise<void> {
  await app.menu("فارسی");
  await page.keyboard.press("Escape");
  await expect(app.sheet).toHaveCount(0);
}

test("the menu changes the language, and a reload keeps it", async ({ app, page }) => {
  await app.open();
  await expect(page.locator(html)).toHaveAttribute("dir", "ltr");
  await app.menu("فارسی");
  await expect(page.locator(html)).toHaveAttribute("lang", "fa");
  await expect(page.locator(html)).toHaveAttribute("dir", "rtl");
  await expect(app.sheet.getByRole("button", { name: "محبوب‌ها" })).toBeVisible();

  await page.reload();
  await expect(tab(page, "خط زمان")).toBeVisible();
  await page.getByRole("button", { name: "منو", exact: true }).click();
  await app.sheet.getByRole("button", { name: "English" }).click();
  await expect(page.locator(html)).toHaveAttribute("dir", "ltr");
  await expect(app.sheet.getByRole("button", { name: "favorites" })).toBeVisible();
});

test("a dump runs the way it was written, in either language", async ({ app, page }) => {
  await app.withDumps("کنار کانال تو غروب.", "the canal at dusk.");
  const way = (body: string) =>
    page
      .locator(".entryBody", { hasText: body })
      .first()
      .evaluate((el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        const [words, box] = [range.getBoundingClientRect(), el.getBoundingClientRect()];
        return words.left - box.left < box.right - words.right ? "from the left" : "from the right";
      });
  await app.tab("timeline");
  expect(await way("کنار")).toBe("from the right");
  expect(await way("canal")).toBe("from the left");

  await inPersian(app, page);
  expect(await way("کنار")).toBe("from the right");
  expect(await way("canal")).toBe("from the left");
});

test("a search doesn't mind which keyboard the letters came from", async ({ app, page }) => {
  await app.withDumps("کتاب‌های قدیمی رو مرتب کردم.", "something else");
  await page.keyboard.press("Control+k");
  // the Arabic ye and kaf, and a space where Persian joins the word
  await app.sheet.getByRole("searchbox").or(app.sheet.getByLabel("Search dumps")).first().fill("كتاب هاي قديمي");
  await expect(app.sheet).toContainText("1 dump");
});

test.describe("a Persian browser", () => {
  test.use({ locale: "fa-IR" });

  test("gets the Persian app, with nothing in English first", async ({ page }) => {
    const seen: string[] = [];
    await page.exposeFunction("saw", (text: string) => void seen.push(text));
    await page.addInitScript(() => {
      const look = () => {
        const tab = document.querySelector<HTMLElement>(".tabs button");
        const shown = tab && getComputedStyle(tab).visibility === "visible" && tab.checkVisibility();
        if (shown && !("booting" in document.documentElement.dataset)) {
          (window as unknown as { saw: (text: string) => void }).saw(tab.innerText);
        }
        requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    });
    await page.goto("/");
    await expect(page.getByRole("button", { name: "ثبت‌نام" }).first()).toBeVisible();
    await expect(page.locator(html)).toHaveAttribute("dir", "rtl");
    await expect.poll(() => seen.length).toBeGreaterThan(0);
    expect(new Set(seen)).toEqual(new Set(["بنویس"]));
  });

  test("the month is a Persian one", async ({ page }) => {
    await page.clock.setFixedTime(new Date("2026-03-25T12:00:00"));
    await page.goto("/");
    await tab(page, "ماه").click();
    await expect(page.locator(".overlay")).toContainText("فروردین");
    await expect(page.getByRole("button", { name: "۱۴۰۵" })).toBeVisible();
  });
});

test("dumps are in the Persian month of their day", async ({ app, page }) => {
  await page.clock.setFixedTime(new Date("2026-03-25T12:00:00"));
  // the last day of 1404 and the first of 1405, both in March
  await app.withDumps(["سال نو شد", "2026-03-21"], ["آخرین روز سال", "2026-03-20"]);
  await inPersian(app, page);
  await tab(page, "ماه").click();
  const cards = page.locator(".gridCard");
  await expect(cards).toHaveCount(1);
  await expect(cards).toContainText("سال نو شد");
  await page.getByRole("button", { name: "ماه قبل" }).click();
  await expect(cards).toHaveCount(1);
  await expect(cards).toContainText("آخرین روز سال");
});

test("the next photo is to the left in Persian", async ({ app, page }) => {
  await app.withDumps("دو تا عکس");
  await inPersian(app, page);
  await app.dumpButton.waitFor();
  await tab(page, "خط زمان").click();
  await app.lit
    .locator('input[type="file"]')
    .first()
    .setInputFiles([picture("a.png"), picture("b.png")]);
  await app.lit.locator(".snap").first().click();
  await expect(page.getByText("۱ از ۲")).toBeVisible();
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByText("۲ از ۲")).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByText("۱ از ۲")).toBeVisible();
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 375, height: 667 }, locale: "fa-IR" });

  test("nothing is cut off at the sides", async ({ page }) => {
    await page.goto("/");
    const themes = ["زیر نور", "چاپی", "نورافکن", "موم", "خاک"];
    for (const theme of themes) {
      await page.getByRole("button", { name: "منو", exact: true }).click();
      await page.getByRole("dialog").getByRole("button", { name: theme, exact: true }).click();
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toHaveCount(0);
      for (const name of ["بنویس", "خط زمان", "ماه"] as const) {
        await tab(page, name).click();
        const cut = () =>
          page.evaluate(() =>
            [...document.querySelectorAll<HTMLElement>(".dz button, .dz textarea, .dz h1, .dz p")]
              .filter((el) => el.checkVisibility({ opacityProperty: true }) && !el.closest(".sift"))
              .filter((el) => {
                const { left, right, width } = el.getBoundingClientRect();
                // handwriting has empty room around it, taken back by a negative margin (see base.css)
                const empty = Math.max(0, -parseFloat(getComputedStyle(el).marginLeft));
                return width && (left + empty < 0 || right - empty > innerWidth);
              })
              .map((el) => el.className + " " + el.innerText),
          );
        await expect.poll(cut, `${theme}, ${name}`).toEqual([]);
      }
    }
  });
});
