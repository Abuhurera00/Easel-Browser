'use client';

import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import {
  LATEST_RELEASE_API,
  REPO_URL,
  parseRelease,
  type Platform,
  type Release,
} from '../lib/release';
import { AppleMark, LinuxMark, WindowsMark } from './PlatformMarks';

type Os = 'windows' | 'mac' | 'linux';

function detectOs(): Os | null {
  const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
  const name = (nav.userAgentData?.platform || nav.userAgent).toLowerCase();
  if (/iphone|ipad|android/.test(name)) return null;
  if (name.includes('mac')) return 'mac';
  if (name.includes('linux') || name.includes('x11')) return 'linux';
  if (name.includes('win')) return 'windows';
  return null;
}

const subscribe = () => () => {};

interface Card {
  os: Os;
  platform: Platform;
  name: string;
  detail: string;
  mark: ReactNode;
}

const CARDS: Card[] = [
  {
    os: 'windows',
    platform: 'windows',
    name: 'Windows',
    detail: '64-bit installer',
    mark: <WindowsMark />,
  },
  { os: 'mac', platform: 'mac-arm', name: 'macOS', detail: 'Apple silicon', mark: <AppleMark /> },
  { os: 'linux', platform: 'linux', name: 'Linux', detail: 'AppImage', mark: <LinuxMark /> },
];

export function Download({ release: built }: { release: Release }) {
  // Pre-rendered without a system; the matching card lights up once the page knows it.
  const os = useSyncExternalStore(subscribe, detectOs, () => null);
  const [release, setRelease] = useState(built);

  // Pick up a release that came out after this page was built.
  useEffect(() => {
    let cancelled = false;
    fetch(LATEST_RELEASE_API, { headers: { Accept: 'application/vnd.github+json' } })
      .then((response) => (response.ok ? response.json() : null))
      .then((json) => {
        const latest = json ? parseRelease(json) : null;
        if (!cancelled && latest && latest.version !== built.version) setRelease(latest);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [built.version]);

  return (
    <div className="downloads">
      <ul className="platforms" aria-label="Download Easel">
        {CARDS.map((card) => {
          const yours = card.os === os;
          return (
            <li key={card.os} className={yours ? 'is-yours' : undefined}>
              <a
                className={`platform platform--${card.os}`}
                href={release.downloads[card.platform]}
                aria-label={`Download Easel for ${card.name}, ${card.detail}`}
              >
                <span className="platform__mark">{card.mark}</span>
                <span className="platform__text">
                  <span className="platform__name">{card.name}</span>
                  <span className="platform__detail">{card.detail}</span>
                </span>
                <ArrowGlyph />
              </a>
            </li>
          );
        })}
      </ul>
      <p className="downloads__more">
        {release.version && <span>Version {release.version}</span>}
        <span>
          Mac with Intel? <a href={release.downloads['mac-intel']}>Get the Intel build</a>
        </span>
        <span>
          <a href={REPO_URL}>Source on GitHub</a>
        </span>
      </p>
    </div>
  );
}

function ArrowGlyph() {
  return (
    <svg className="platform__arrow" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <path
        d="M8 2.75v8.5m0 0L4.5 7.75M8 11.25l3.5-3.5M3.5 13.75h9"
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
