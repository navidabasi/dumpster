import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { HOME_SCRIPT } from "@/lib/home";
import { LATE_SCRIPT } from "@/lib/late";
import { LOCK_SCRIPT } from "@/lib/lock";
import { THEME_SCRIPT } from "@/lib/theme-storage";
import { LANG_SCRIPT } from "@/words";
import "@fontsource-variable/inter";
import "@fontsource-variable/figtree";
import "@fontsource-variable/gabarito";
import "@fontsource-variable/vazirmatn";
// The order matters: later files adjust earlier ones.
import "@/styles/base.css";
import "@/styles/shared.css";
import "@/styles/light.css";
import "@/styles/light-tuning.css";
import "@/styles/glow.css";
import "@/styles/app.css";
import "@/styles/cards.css";
import "@/styles/lock.css";
import "@/styles/rtl.css";

const priestacy = localFont({
  src: "./fonts/Priestacy.woff2",
  variable: "--script",
  display: "swap",
  adjustFontFallback: false,
});

/** The same handwriting for Persian and Arabic letters. Only fetched where there are some. */
const playpen = localFont({
  src: "../../node_modules/@fontsource-variable/playpen-sans-arabic/files/playpen-sans-arabic-arabic-wght-normal.woff2",
  weight: "100 800",
  variable: "--script-fa",
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  declarations: [
    // next to the thin letters of Priestacy
    { prop: "size-adjust", value: "68%" },
    { prop: "unicode-range", value: "U+0600-06FF, U+200C-200D, U+FB50-FDFF, U+FE70-FEFF" },
  ],
});

export const metadata: Metadata = {
  title: "dumpster.",
  description: "Dump your ideas, thoughts, or journal entries with photos.",
  other: {
    "apple-mobile-web-app-capable": "yes",
    "apple-mobile-web-app-status-bar-style": "black-translucent",
  },
};

export const viewport: Viewport = {
  themeColor: "#0f0a10",
  viewportFit: "cover",
  // only photos can be enlarged, and they do that themselves (see viewer.tsx)
  maximumScale: 1,
  userScalable: false,
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    // the scripts below may change <html> before React arrives
    <html lang="en" className={`${priestacy.variable} ${playpen.variable}`} suppressHydrationWarning>
      <head>
        <script id="first" dangerouslySetInnerHTML={{ __html: `${LANG_SCRIPT};${LATE_SCRIPT}` }} />
        <script dangerouslySetInnerHTML={{ __html: `${THEME_SCRIPT};${LOCK_SCRIPT}` }} />
        <script dangerouslySetInnerHTML={{ __html: HOME_SCRIPT }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
