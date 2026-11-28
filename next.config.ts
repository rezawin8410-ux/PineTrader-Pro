import type { NextConfig } from "next";

// Two build modes:
//  - default (server): standalone Next.js server with API routes + Prisma
//  - NEXT_PUBLIC_STATIC=1: pure static export for GitHub Pages — the client-side
//    shim in src/lib/static-shim.ts serves every /api/* endpoint from the browser
const isStatic = process.env.NEXT_PUBLIC_STATIC === "1";
const basePath = process.env.NEXT_PUBLIC_BASE_PATH || "/PineTrader-Pro";

const common = {
  typescript: { ignoreBuildErrors: true },
  reactStrictMode: false,
};

const nextConfig: NextConfig = isStatic
  ? {
      ...common,
      output: "export",
      basePath,
      images: { unoptimized: true },
      env: {
        NEXT_PUBLIC_STATIC: "1",
        NEXT_PUBLIC_BASE_PATH: basePath,
      },
    }
  : {
      ...common,
      output: "standalone",
    };

export default nextConfig;
