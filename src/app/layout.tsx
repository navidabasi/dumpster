import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";

const priestacy = localFont({
  src: "../../public/fonts/Priestacy.otf",
  variable: "--font-priestacy",
  display: "swap",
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
  themeColor: "#221f2b",
  viewportFit: "cover",
  maximumScale: 1,
  userScalable: false,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className={priestacy.variable}>{children}</body>
    </html>
  );
}
