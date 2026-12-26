/** The files a page is made of. Their names carry a hash, so a new version always has new ones. */
const filesOf = (page: Document): string[] =>
  [...page.querySelectorAll("script[src], link[href]")]
    .map((node) => node.getAttribute("src") ?? node.getAttribute("href") ?? "")
    .filter((name) => name.startsWith("/_next/static/"));

/** Whether there is a newer version than the one on screen. Without a connection: not that we know. */
export async function isOutdated(): Promise<boolean> {
  try {
    // asks the server every time, and leaves the browser with the new page for when it reloads
    const answer = await fetch("/", { cache: "no-cache" });
    if (!answer.ok) return false;
    const here = new Set(filesOf(document));
    return filesOf(new DOMParser().parseFromString(await answer.text(), "text/html")).some((name) => !here.has(name));
  } catch {
    return false;
  }
}
