import type { MetadataRoute } from "next";

export const dynamic = "force-static";

/** What a phone or computer needs to know to keep dumpster as an app. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "dumpster.",
    short_name: "dumpster",
    description: "Dump your ideas, thoughts, or journal entries with photos.",
    start_url: "/",
    display: "standalone",
    background_color: "#0f0a10",
    theme_color: "#0f0a10",
    icons: [
      { src: "/icons/192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/512.png", sizes: "512x512", type: "image/png" },
      // Android cuts its own shape out of this one
      { src: "/icons/full-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
