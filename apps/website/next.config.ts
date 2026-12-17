import type { NextConfig } from 'next';

// The site is a static export, so it can be hosted anywhere (GitHub Pages included).
// SITE_BASE_PATH is set when the site lives under a sub-path, such as /Easel-Browser.
const basePath = process.env.SITE_BASE_PATH ?? '';

const config: NextConfig = {
  output: 'export',
  basePath,
  trailingSlash: true,
  images: { unoptimized: true },
  env: { NEXT_PUBLIC_BASE_PATH: basePath },
};

export default config;
