import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { HOME_SCRIPT } from "@/lib/home";
import { THEME_SCRIPT } from "@/lib/theme-storage";
import "@fontsource-variable/inter";
import "@fontsource-variable/figtree";
import "@fontsource-variable/gabarito";
// The order matters: later files adjust earlier ones.
import "@/styles/base.css";
import "@/styles/shared.css";
import "@/styles/light.css";
import "@/styles/light-tuning.css";
import "@/styles/glow.css";
import "@/styles/app.css";
import "@/styles/cards.css";

const priestacy = localFont({
  src: "./fonts/Priestacy.otf",
  variable: "--script",
  display: "swap",
  adjustFontFallback: false,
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
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    // the script below may change <html> before React arrives
    <html lang="en" className={priestacy.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: HOME_SCRIPT }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
