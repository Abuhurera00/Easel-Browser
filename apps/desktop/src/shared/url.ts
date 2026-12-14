export const DEFAULT_SEARCH_URL = 'https://duckduckgo.com/?q=';

const ALLOWED_PROTOCOLS = new Set(['http:', 'https:']);

/** True for URLs a tile may load. Everything else (file:, javascript:, data:, ...) is refused. */
export function isAllowedTileUrl(url: string): boolean {
  if (url === 'about:blank') return true;
  try {
    return ALLOWED_PROTOCOLS.has(new URL(url).protocol);
  } catch {
    return false;
  }
}

function looksLikeHost(input: string): boolean {
  if (/\s/.test(input)) return false;
  const host = input.split(/[/?#]/, 1)[0] ?? '';
  const hostname = host.replace(/:\d+$/, '');
  if (hostname === 'localhost') return true;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(hostname)) return true;
  if (/^\[[0-9a-f:]+\]$/i.test(hostname)) return true;
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(hostname) && /[a-z]{2,}$/i.test(hostname);
}

function isLocalHost(input: string): boolean {
  return /^(localhost|127\.\d+\.\d+\.\d+|\[::1\])(:\d+)?([/?#]|$)/i.test(input);
}

/**
 * Turn what the user typed in an address bar into a URL to load.
 * Full http(s) URLs pass through, host-like input gets a scheme, anything else becomes a search.
 * Returns null for empty input.
 */
export function normalizeAddress(input: string, searchUrl = DEFAULT_SEARCH_URL): string | null {
  const text = input.trim();
  if (text === '') return null;

  if (/^https?:\/\//i.test(text)) {
    try {
      return new URL(text).toString();
    } catch {
      // Fall through to search.
    }
  } else if (looksLikeHost(text)) {
    const scheme = isLocalHost(text) ? 'http://' : 'https://';
    try {
      return new URL(scheme + text).toString();
    } catch {
      // Fall through to search.
    }
  }

  return searchUrl + encodeURIComponent(text);
}
