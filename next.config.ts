import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Everything happens in the browser, so the build is plain files that any host can serve.
  output: "export",
  turbopack: {
    root: process.cwd(),
  },
};

export default nextConfig;
