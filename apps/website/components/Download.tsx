'use client';

import { useSyncExternalStore } from 'react';
import { REPO_URL, type Platform, type Release } from '../lib/release';

type Os = 'windows' | 'mac' | 'linux';

function detectOs(): Os {
  const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
  const name = (nav.userAgentData?.platform ?? nav.userAgent).toLowerCase();
  if (name.includes('mac')) return 'mac';
  if (name.includes('linux') && !name.includes('android')) return 'linux';
  return 'windows';
}

const noop = () => () => {};

const PRIMARY: Record<Os, { label: string; platform: Platform }> = {
  windows: { label: 'Download for Windows', platform: 'windows' },
  mac: { label: 'Download for Mac', platform: 'mac-arm' },
  linux: { label: 'Download for Linux', platform: 'linux' },
};

const OTHERS: { platform: Platform; label: string }[] = [
  { platform: 'windows', label: 'Windows' },
  { platform: 'mac-arm', label: 'Mac with Apple silicon' },
  { platform: 'mac-intel', label: 'Mac with Intel' },
  { platform: 'linux', label: 'Linux' },
];

export function Download({ release }: { release: Release }) {
  // The page is pre-rendered, so it starts with Windows and switches once it knows the system.
  const os = useSyncExternalStore(noop, detectOs, () => 'windows' as Os);
  const primary = PRIMARY[os];

  return (
    <div className="action">
      <div className="buttons">
        <a className="primary" href={release.downloads[primary.platform]}>
          <DownloadGlyph />
          {primary.label}
        </a>
        <a className="secondary" href={REPO_URL}>
          <GitHubGlyph />
          View on GitHub
        </a>
      </div>
      <p className="others">
        {release.version ? `Version ${release.version} for ` : 'Also for '}
        {OTHERS.map((item, index) => (
          <span key={item.platform}>
            {index > 0 && (index === OTHERS.length - 1 ? ' and ' : ', ')}
            <a href={release.downloads[item.platform]}>{item.label}</a>
          </span>
        ))}
        .
      </p>
    </div>
  );
}

function DownloadGlyph() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <path
        d="M8 2.5v8m0 0L4.75 7.25M8 10.5l3.25-3.25M3 13.5h10"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function GitHubGlyph({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true">
      <path
        fill="currentColor"
        d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"
      />
    </svg>
  );
}
