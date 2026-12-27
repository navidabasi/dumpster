"use client";

import { useLayoutEffect } from "react";
import { restoreLang, useWords } from "@/state/lang";

export function Lost() {
  const t = useWords().lost;
  useLayoutEffect(() => {
    restoreLang();
    // the scripts in the head hid the page for the app to dress it, and this page always looks the same
    delete document.documentElement.dataset.booting;
    document.documentElement.style.backgroundColor = "";
  }, []);
  return (
    <>
      <h1>{t.title}</h1>
      {/* a plain link on purpose: the app starts fresh on its own page */}
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
      <a href="/">{t.write}</a>
    </>
  );
}
