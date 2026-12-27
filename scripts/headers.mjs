// Runs after `next build`. Makes the Content-Security-Policy in out/_headers fit this exact build: only the
// inline scripts Next.js wrote into the pages may run. Moves the script that notices lost files
// (src/lib/late.ts) in front of the files it has to notice. And writes out/sw.js, which keeps the app on the
// phone, with the names of all the files there are.
import { createHash } from "node:crypto";
import { readdir, readFile, writeFile } from "node:fs/promises";

const sha256 = (what) => createHash("sha256").update(what);

const pages = (await readdir("out")).filter((name) => name.endsWith(".html"));
const hashes = new Set();
for (const page of pages) {
  let html = await readFile(`out/${page}`, "utf8");
  const [first] = html.match(/<script id="first">[\s\S]*?<\/script>/) ?? [];
  if (!first) throw new Error(`scripts/headers.mjs found no first script in out/${page}.`);
  // split and join, because the script holds signs that mean something to replace()
  html = html.split(first).join("");
  const at = html.indexOf("<link");
  html = html.slice(0, at) + first + html.slice(at);
  await writeFile(`out/${page}`, html);
  for (const [, attributes, code] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) {
    if (/\ssrc=/.test(attributes) || !code) continue;
    hashes.add(`'sha256-${sha256(code).digest("base64")}'`);
  }
}

const before = await readFile("out/_headers", "utf8");
const after = before.replace("script-src 'self' 'unsafe-inline'", `script-src 'self' ${[...hashes].join(" ")}`);
const longest = Math.max(...after.split("\n").map((line) => line.length));
if (after === before || !hashes.size) throw new Error("scripts/headers.mjs found nothing to change in out/_headers.");
if (longest > 2000) throw new Error(`A line in out/_headers is ${longest} characters long; Cloudflare allows 2000.`);
await writeFile("out/_headers", after);

const files = (await readdir("out", { recursive: true, withFileTypes: true }))
  .filter((entry) => entry.isFile())
  .map((entry) => `${entry.parentPath}/${entry.name}`.replaceAll("\\", "/").slice("out".length));
const home = await readFile("out/index.html", "utf8");
// the page, and what it asks for by name; only very old browsers take the noModule one
const asked = home.replace(/<script[^>]*noModule[^>]*>/g, "");
const needed = ["/", ...files.filter((path) => path.startsWith("/_next/static/") && asked.includes(path))].sort();
const rest = files.filter(
  (path) =>
    /^\/(_next\/static\/(?!.*Manifest)|peeps|sounds|icons|manifest|favicon|apple-icon)/.test(path) &&
    !needed.includes(path),
);
if (needed.length < 5) throw new Error("scripts/headers.mjs found no scripts in out/index.html.");
const worker = (await readFile("scripts/sw.js", "utf8"))
  .replace("__NEEDED__", JSON.stringify(needed))
  .replace("__REST__", JSON.stringify(rest.sort()));
const version = sha256(worker + home)
  .digest("hex")
  .slice(0, 12);
await writeFile("out/sw.js", worker.replace("__VERSION__", version));
console.log(`out/_headers: ${hashes.size} inline scripts allowed by hash.`);
console.log(`out/sw.js: version ${version}, ${needed.length} files to open with, ${rest.length} more kept once used.`);
