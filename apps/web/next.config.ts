import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["maplibre-gl", "@mapbox/mapbox-gl-draw"],
  webpack: (config) => {
    config.resolve.alias = {
      ...config.resolve.alias,
      "mapbox-gl": "maplibre-gl",
    };
    return config;
  },
  turbopack: {
    resolveAlias: {
      "mapbox-gl": "maplibre-gl",
    },
  },
};

export default nextConfig;
