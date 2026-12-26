import { expect, test } from "./app";

test("a new version asks to refresh, on opening and on coming back, and keeps what was being written", async ({
  app,
  page,
}) => {
  await app.withDumps("one");
  const prompt = page.getByText("a new version is ready.");
  await app.box.fill("half a thought");
  await page.waitForTimeout(800);
  await expect(prompt).toHaveCount(0);

  // what the site answers after a new version was published
  let published = true;
  await page.route(
    (url) => url.pathname === "/",
    async (route) => {
      if (!published || route.request().resourceType() === "document") return route.continue();
      const answer = await route.fetch();
      const body = (await answer.text()).replace(
        /\/_next\/static\/chunks\/[\w.~-]+\.js/,
        "/_next/static/chunks/new.js",
      );
      await route.fulfill({ response: answer, body });
    },
  );
  const comeBack = () => page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await comeBack();
  await expect(prompt).toBeVisible();
  await page.getByRole("button", { name: "Not now" }).click();
  await expect(prompt).toHaveCount(0);

  await page.reload();
  await expect(prompt).toBeVisible();
  published = false;
  await Promise.all([page.waitForEvent("load"), page.getByRole("button", { name: "refresh" }).click()]);
  await expect(app.box).toHaveValue("half a thought");
  await page.waitForTimeout(800);
  await expect(prompt).toHaveCount(0);
});

test("an address that does not exist is never remembered", async ({ request }) => {
  for (const address of ["/_next/static/chunks/nope.js", "/nope"]) {
    const answer = await request.get(address);
    expect(answer.status(), address).toBe(404);
    expect(answer.headers()["cache-control"], address).toBe("no-store");
    expect(await answer.text()).toContain("<html");
  }
});
