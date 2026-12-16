/**
 * User agents for tile pages.
 *
 * Electron's default user agent names the app and Electron, and some sites treat that as an
 * unknown or outdated browser. Tiles present themselves as the Chromium they run on instead,
 * as a desktop or (for tiles in mobile view) a phone browser. The format follows Chrome's
 * reduced user agent: only the major version is real.
 */

export type UserAgentPlatform = 'win32' | 'darwin' | 'linux';

export function userAgentFor(
  mobile: boolean,
  chromeVersion: string,
  platform: string = process.platform,
): string {
  const major = chromeVersion.split('.')[0] || '0';
  const chrome = `Chrome/${major}.0.0.0`;
  if (mobile) {
    return `Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) ${chrome} Mobile Safari/537.36`;
  }
  const system =
    platform === 'darwin'
      ? 'Macintosh; Intel Mac OS X 10_15_7'
      : platform === 'linux'
        ? 'X11; Linux x86_64'
        : 'Windows NT 10.0; Win64; x64';
  return `Mozilla/5.0 (${system}) AppleWebKit/537.36 (KHTML, like Gecko) ${chrome} Safari/537.36`;
}

/**
 * Client hint headers that must agree with a mobile user agent; without them a site that reads
 * hints instead of the user agent string would still see a desktop browser.
 */
export function mobileClientHints(headers: Record<string, string>): Record<string, string> {
  const next = { ...headers };
  for (const name of Object.keys(next)) {
    const lower = name.toLowerCase();
    if (lower === 'sec-ch-ua-mobile') next[name] = '?1';
    if (lower === 'sec-ch-ua-platform') next[name] = '"Android"';
  }
  return next;
}
