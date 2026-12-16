import { describe, expect, it } from 'vitest';
import { mobileClientHints, userAgentFor } from './user-agent';

describe('userAgentFor', () => {
  it('reports the real Chromium major version and nothing about Electron or the app', () => {
    const agent = userAgentFor(false, '140.0.7339.41', 'win32');
    expect(agent).toContain('Chrome/140.0.0.0');
    expect(agent).toContain('Windows NT 10.0');
    expect(agent).not.toMatch(/Electron|Easel/);
  });

  it('matches the platform on macOS and Linux', () => {
    expect(userAgentFor(false, '140.0', 'darwin')).toContain('Macintosh');
    expect(userAgentFor(false, '140.0', 'linux')).toContain('Linux x86_64');
  });

  it('presents a phone browser in mobile view', () => {
    const agent = userAgentFor(true, '140.0', 'win32');
    expect(agent).toContain('Android');
    expect(agent).toContain('Mobile Safari');
  });
});

describe('mobileClientHints', () => {
  it('turns the mobile and platform hints to a phone, keeping other headers', () => {
    const next = mobileClientHints({
      'sec-ch-ua-mobile': '?0',
      'Sec-CH-UA-Platform': '"Windows"',
      Accept: 'text/html',
    });
    expect(next).toEqual({
      'sec-ch-ua-mobile': '?1',
      'Sec-CH-UA-Platform': '"Android"',
      Accept: 'text/html',
    });
  });
});
