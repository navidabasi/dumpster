import type { Metadata } from "next";
import "./globals.css";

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
      <body>{children}</body>
    </html>
  );
}
