import { FALLBACK_RELEASE, LATEST_RELEASE_API, parseRelease, type Release } from './release';

/** Runs while the site is built. GITHUB_TOKEN is optional; it only raises the API rate limit. */
export async function latestRelease(): Promise<Release> {
  try {
    const headers: Record<string, string> = {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'easel-website-build',
    };
    if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
    const response = await fetch(LATEST_RELEASE_API, { headers });
    if (!response.ok) return FALLBACK_RELEASE;
    return parseRelease(await response.json()) ?? FALLBACK_RELEASE;
  } catch {
    return FALLBACK_RELEASE;
  }
}
