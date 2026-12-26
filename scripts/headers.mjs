// Runs after `next build`. Makes the Content-Security-Policy in out/_headers fit this exact build:
// only the inline scripts Next.js wrote into the pages may run, and only your own Firebase auth
// domain may be framed. Also tells worker/ which Firebase project to believe.
import { createHash } from "node:crypto";
import { readdir, readFile, writeFile } from "node:fs/promises";
import nextEnv from "@next/env";
import { clean } from "../src/data/clean.ts";

nextEnv.loadEnvConfig(process.cwd());

const pages = (await readdir("out")).filter((name) => name.endsWith(".html"));
const hashes = new Set();
for (const page of pages) {
  const html = await readFile(`out/${page}`, "utf8");
  for (const [, attributes, code] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) {
    if (/\ssrc=/.test(attributes) || !code) continue;
    hashes.add(`'sha256-${createHash("sha256").update(code).digest("base64")}'`);
  }
}

const authDomain = clean(process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN);
const before = await readFile("out/_headers", "utf8");
const after = before
  .replace("script-src 'self' 'unsafe-inline'", `script-src 'self' ${[...hashes].join(" ")}`)
  .replace("frame-src https://*.firebaseapp.com", `frame-src https://${authDomain || "*.firebaseapp.com"}`);

const longest = Math.max(...after.split("\n").map((line) => line.length));
if (after === before || !hashes.size) throw new Error("scripts/headers.mjs found nothing to change in out/_headers.");
if (longest > 2000) throw new Error(`A line in out/_headers is ${longest} characters long; Cloudflare allows 2000.`);

await writeFile("out/_headers", after);
await writeFile("out/project.txt", clean(process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID));
console.log(`out/_headers: ${hashes.size} inline scripts allowed by hash.`);
