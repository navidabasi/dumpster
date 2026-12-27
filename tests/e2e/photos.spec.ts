import type { Page } from "@playwright/test";
import { expect, test } from "./app";

/** Photos with something to see in them, drawn in the page. */
async function drawn(page: Page, count: number) {
  const all = await page.evaluate((count) => {
    const box = document.createElement("canvas");
    [box.width, box.height] = [1200, 900];
    const pen = box.getContext("2d")!;
    return Array.from({ length: count }, (_, k) => {
      for (let i = 0; i < 12; i++) {
        pen.fillStyle = `hsl(${k * 80 + i * 9} 60% 50%)`;
        pen.fillRect(i * 100, 0, 100, 900);
      }
      return box.toDataURL("image/jpeg", 0.8).split(",")[1];
    });
  }, count);
  return all.map((data, k) => ({ name: `${k}.jpg`, mimeType: "image/jpeg", buffer: Buffer.from(data, "base64") }));
}

test("a dump waits for photos that are still being made smaller", async ({ app, page }) => {
  await app.withDumps("an older one");
  await page.evaluate(() => {
    const make = window.createImageBitmap.bind(window) as (...all: unknown[]) => Promise<ImageBitmap>;
    window.createImageBitmap = (async (...all: unknown[]) => {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      return make(...all);
    }) as typeof window.createImageBitmap;
  });
  await page.getByLabel("Add photos").setInputFiles(await drawn(page, 2));
  await app.dump("with both photos");
  await expect(app.lit).toContainText("with both photos", { timeout: 15_000 });
  await expect(app.lit.getByRole("button", { name: /^Open photo/ })).toHaveCount(2);
  const { dumps } = await app.stored();
  expect(dumps.find(({ body }) => body === "with both photos")?.photos).toHaveLength(2);
});

test("a photo can be enlarged bit by bit, and follows the hand one to one", async ({ app, page }) => {
  await app.withDumps("no photos");
  await page.getByLabel("Add photos").setInputFiles(await drawn(page, 1));
  await app.dump("one photo");
  await expect(app.lit).toContainText("one photo", { timeout: 15_000 });
  await app.still();
  await app.lit.getByRole("button", { name: "Open photo 1 of 1" }).click();
  const photo = page.locator(".vp.main img");
  await page.waitForTimeout(1000);
  const box = async () => (await photo.boundingBox())!;

  // in the middle by itself: an iPhone may forget to work out again where a transform in percents puts it
  const place = await page.locator(".vp.main").evaluate((main) => {
    const [a, b] = [main, main.closest(".vstage")!].map((each) => each.getBoundingClientRect());
    return {
      x: a.x + a.width / 2 - b.x - b.width / 2,
      y: a.y + a.height / 2 - b.y - b.height / 2,
      percents: main.style.transform.includes("%"),
    };
  });
  expect(place).toEqual({ x: expect.closeTo(0, 0), y: expect.closeTo(0, 0), percents: false });

  const widths = [(await box()).width];
  await page.mouse.move(760, 380);
  for (let k = 0; k < 4; k++) {
    await page.mouse.wheel(0, -100);
    await page.waitForTimeout(450);
    widths.push((await box()).width);
  }
  for (let k = 1; k < widths.length; k++) expect(widths[k]).toBeGreaterThan(widths[k - 1] * 1.05);

  const before = await box();
  await page.mouse.down();
  await page.mouse.move(700, 360, { steps: 8 });
  await page.waitForTimeout(150);
  const after = await box();
  expect(Math.abs(after.x - before.x + 60)).toBeLessThan(3);
  expect(Math.abs(after.y - before.y + 20)).toBeLessThan(3);
  await page.mouse.up();
  await page.waitForTimeout(500);
  const rest = await box();
  await page.mouse.move(200, 200);
  await page.waitForTimeout(400);
  expect(await box(), "it stays where it was put").toEqual(rest);
});

test("the small photos lift under the pointer, and sliding over them opens nothing", async ({ app, page }) => {
  await app.withDumps("no photos");
  await page.getByLabel("Add photos").setInputFiles(await drawn(page, 4));
  await app.dump("four photos");
  await expect(app.lit).toContainText("four photos", { timeout: 15_000 });
  await app.still();
  const deal = app.lit.locator(".deal");
  const lifted = () =>
    deal.evaluate((row) => {
      const ups = [...row.children].map((one) => Number((one as HTMLElement).style.getPropertyValue("--up")) || 0);
      return ups.indexOf(Math.max(...ups));
    });
  const { x, y, width, height } = (await deal.boundingBox())!;
  await page.mouse.move(x + width * 0.1, y + height / 2, { steps: 4 });
  await expect.poll(lifted).toBe(0);
  await page.mouse.move(x + width * 0.9, y + height / 2, { steps: 12 });
  await expect.poll(lifted).toBe(3);
  await expect(page.locator(".vstage")).toHaveCount(0);
});

test("what a camera writes into a photo is gone before it leaves the phone", async ({ app, page }) => {
  await app.withDumps("no photos");
  // smaller than the app would make it, which is when it is tempted to leave a photo alone
  const small = await page.evaluate(() => {
    const box = document.createElement("canvas");
    [box.width, box.height] = [900, 600];
    const pen = box.getContext("2d")!;
    for (let i = 0; i < 900; i += 3) {
      pen.fillStyle = `hsl(${i} 70% ${30 + (i % 40)}%)`;
      pen.fillRect(i, 0, 3, 600);
    }
    return box.toDataURL("image/jpeg", 0.3).split(",")[1];
  });
  const photo = Buffer.from(small, "base64");
  // which camera, when and where, the way a phone writes it: right behind the first two bytes
  const entry = (tag: number, type: number, count: number, value: number) => {
    const field = Buffer.alloc(12);
    field.writeUInt16BE(tag, 0);
    field.writeUInt16BE(type, 2);
    field.writeUInt32BE(count, 4);
    field.writeUInt32BE(value, 8);
    return field;
  };
  const words = Buffer.from("SecretPhone 12\0", "latin1");
  const note = Buffer.concat([
    Buffer.from("Exif\0\0MM\0*\0\0\0\b\0\x02", "latin1"),
    entry(0x0110, 2, words.length, 38),
    entry(0x8825, 4, 1, 38 + words.length),
    Buffer.alloc(4),
    words,
    Buffer.from("\0\x01", "latin1"),
    entry(1, 2, 2, 0x4e000000),
    Buffer.alloc(4),
  ]);
  const head = Buffer.from([0xff, 0xe1, 0, 0]);
  head.writeUInt16BE(note.length + 2, 2);
  const buffer = Buffer.concat([photo.subarray(0, 2), head, note, photo.subarray(2)]);
  expect(buffer.includes("SecretPhone")).toBe(true);

  await page.getByLabel("Add photos").setInputFiles({ name: "IMG_1.jpg", mimeType: "image/jpeg", buffer });
  await app.dump("where was this?");
  await expect(app.lit).toContainText("where was this?", { timeout: 15_000 });
  await expect(app.lit.getByRole("button", { name: /^Open photo/ })).toHaveCount(1);
  const kept = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve) => {
      const request = indexedDB.open("dumpster-local");
      request.onsuccess = () => resolve(request.result);
    });
    const all = await new Promise<unknown[]>((resolve) => {
      const request = db.transaction("files").objectStore("files").getAll();
      request.onsuccess = () => resolve(request.result);
    });
    db.close();
    const texts = all.map(async (one) => {
      const blob =
        one instanceof Blob ? one : (Object.values(one as object).find((part) => part instanceof Blob) as Blob);
      return new TextDecoder("latin1").decode(await blob.arrayBuffer());
    });
    return Promise.all(texts);
  });
  expect(kept).toHaveLength(1);
  expect(kept[0].length).toBeGreaterThan(1000);
  expect(kept[0]).not.toMatch(/Exif|SecretPhone|GPS/);
});
