import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { expect, test } from "./app";

/** The same site, but with a switch: once it is `newer`, it is the next version of the app. */
async function site(
  from: string,
): Promise<{ server: Server; address: string; state: { newer: boolean; lost: number } }> {
  const state = { newer: false, lost: 0 };
  const server = createServer(async (request, answer) => {
    const path = request.url ?? "/";
    if (path === "/_next/static/chunks/new.js") {
      if (state.lost-- > 0) return void request.socket.destroy();
      answer.setHeader("Content-Type", "text/javascript");
      return void answer.end("window.isNew = true");
    }
    const real = await fetch(from + path);
    let body: Buffer | string = Buffer.from(await real.arrayBuffer());
    if (state.newer && path === "/sw.js")
      body = body
        .toString()
        .replace(/const VERSION = ".*"/, 'const VERSION = "next"')
        .replace('["/",', '["/", "/_next/static/chunks/new.js",');
    if (state.newer && path === "/")
      body = body.toString().replace("</body>", '<script src="/_next/static/chunks/new.js"></script></body>');
    for (const name of ["Content-Type", "Cache-Control", "Content-Security-Policy"])
      if (real.headers.has(name)) answer.setHeader(name, real.headers.get(name)!);
    answer.statusCode = real.status;
    answer.end(body);
  });
  await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
  return { server, address: `http://127.0.0.1:${(server.address() as AddressInfo).port}/`, state };
}

test("a new version comes in whole, asks to refresh, and keeps what was being written", async ({
  app,
  page,
  baseURL,
}) => {
  const { server, address, state } = await site(baseURL!);
  const isNew = () => page.evaluate(() => "isNew" in window);
  await page.goto(address);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await app.box.fill("half a thought");
  const prompt = page.getByText("a new version is ready.");
  await page.waitForTimeout(800);
  await expect(prompt).toHaveCount(0);

  // two files get lost on the way, which is nothing they should notice
  Object.assign(state, { newer: true, lost: 2 });
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(prompt).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: "Not now" }).click();
  await expect(prompt).toHaveCount(0);

  await page.reload();
  expect(await isNew(), "still the old one, until they say so").toBe(false);
  await expect(prompt).toBeVisible();
  await Promise.all([page.waitForEvent("load"), page.getByRole("button", { name: "refresh" }).click()]);
  await expect.poll(isNew).toBe(true);
  await expect(app.box).toHaveValue("half a thought");
  await page.waitForTimeout(800);
  await expect(prompt).toHaveCount(0);
  expect(await page.evaluate(() => caches.keys()), "nothing of the old one stays").toEqual(
    expect.arrayContaining(["app-next", "kept"]),
  );
  expect(await page.evaluate(async () => (await caches.keys()).length)).toBe(2);

  // and from now on it needs nobody
  await new Promise((closed) => {
    server.close(closed);
    server.closeAllConnections();
  });
  await page.reload();
  await expect(app.box).toHaveValue("half a thought");
  expect(await isNew()).toBe(true);
});

test("an address that does not exist is never remembered", async ({ request }) => {
  for (const address of ["/_next/static/chunks/nope.js", "/nope"]) {
    const answer = await request.get(address);
    expect(answer.status(), address).toBe(404);
    expect(answer.headers()["cache-control"], address).toBe("no-store");
    expect(await answer.text()).toContain("<html");
  }
});
