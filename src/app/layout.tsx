import type { Metadata } from "next";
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
