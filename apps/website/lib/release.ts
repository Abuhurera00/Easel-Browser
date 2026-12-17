// Reads the latest Easel release from GitHub when the site is built, so the download
// buttons point straight at the installers. If GitHub can't be reached, every button
// falls back to the releases page.

export const REPO_URL = 'https://github.com/Abuhurera00/Easel-Browser';
export const RELEASES_URL = `${REPO_URL}/releases/latest`;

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

const FALLBACK: Release = {
  version: null,
  downloads: {
    windows: RELEASES_URL,
    'mac-arm': RELEASES_URL,
    'mac-intel': RELEASES_URL,
    linux: RELEASES_URL,
  },
};

interface GitHubRelease {
  tag_name: string;
  assets: { name: string; browser_download_url: string }[];
}

export async function latestRelease(): Promise<Release> {
  try {
    const headers: Record<string, string> = {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'easel-website-build',
    };
    if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
    const response = await fetch(
      'https://api.github.com/repos/Abuhurera00/Easel-Browser/releases/latest',
      { headers },
    );
    if (!response.ok) return FALLBACK;
    const release = (await response.json()) as GitHubRelease;
    const downloads = { ...FALLBACK.downloads };
    for (const platform of Object.keys(PATTERNS) as Platform[]) {
      const asset = release.assets.find((a) => PATTERNS[platform].test(a.name));
      if (asset) downloads[platform] = asset.browser_download_url;
    }
    return { version: release.tag_name.replace(/^v/, ''), downloads };
  } catch {
    return FALLBACK;
  }
}
