// Where each installer lives. The site reads the latest GitHub release when it is built,
// and the page checks again in the browser, so a new release shows up without a rebuild.
// If GitHub can't be reached, every link falls back to the releases page.

export const REPO = 'Abuhurera00/Easel-Browser';
export const REPO_URL = `https://github.com/${REPO}`;
export const RELEASES_URL = `${REPO_URL}/releases/latest`;
export const LATEST_RELEASE_API = `https://api.github.com/repos/${REPO}/releases/latest`;

export type Platform = 'windows' | 'mac-arm' | 'mac-intel' | 'linux';

export interface Release {
  version: string | null;
  downloads: Record<Platform, string>;
}

const PATTERNS: Record<Platform, RegExp> = {
  windows: /-win-x64\.exe$/,
  'mac-arm': /-mac-arm64\.dmg$/,
  'mac-intel': /-mac-x64\.dmg$/,
  linux: /-linux-x86_64\.AppImage$/,
};

export const FALLBACK_RELEASE: Release = {
  version: null,
  downloads: {
    windows: RELEASES_URL,
    'mac-arm': RELEASES_URL,
    'mac-intel': RELEASES_URL,
    linux: RELEASES_URL,
  },
};

interface GitHubRelease {
  tag_name?: unknown;
  assets?: { name: string; browser_download_url: string }[];
}

/** Turns a GitHub "latest release" response into download links; null if it doesn't look right. */
export function parseRelease(json: unknown): Release | null {
  const release = json as GitHubRelease;
  if (typeof release?.tag_name !== 'string' || !Array.isArray(release.assets)) return null;
  const downloads = { ...FALLBACK_RELEASE.downloads };
  for (const platform of Object.keys(PATTERNS) as Platform[]) {
    const asset = release.assets.find((a) => PATTERNS[platform].test(a.name));
    if (asset) downloads[platform] = asset.browser_download_url;
  }
  return { version: release.tag_name.replace(/^v/, ''), downloads };
}
