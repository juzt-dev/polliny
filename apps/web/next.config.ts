import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    resolveAlias: {
      // Anchor's browser build keeps a `require("fs")` for NodeWallet, which
      // the dashboard never uses; give browser bundles an empty module.
      fs: { browser: "./lib/client/empty-module.ts" },
    },
  },
};

export default nextConfig;
