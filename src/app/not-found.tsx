import type { Metadata } from "next";

export const metadata: Metadata = { title: "nothing here. dumpster." };

export default function NotFound() {
  return (
    <main className="lost">
      <p className="lostLogo">dumpster.</p>
      <h1>nothing was dumped here.</h1>
      {/* a plain link on purpose: the app starts fresh on its own page */}
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
      <a href="/">write something</a>
    </main>
  );
}
