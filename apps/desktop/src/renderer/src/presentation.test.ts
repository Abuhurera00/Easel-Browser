import { describe, expect, it } from 'vitest';
import { TILE_BAR_HEIGHT } from '@easel/canvas-core';
import {
  carriesLink,
  dropRect,
  droppedUrl,
  expandedFrame,
  presentationAt,
  presentedPageBounds,
} from './presentation';

const data = (formats: Record<string, string>) => ({
  getData: (format: string) => formats[format] ?? '',
});

describe('expand presentation', () => {
  const tile = { x: 100, y: 50, width: 400, height: 300 };
  const camera = { x: 0, y: 0, zoom: 0.5 };
  const frame = expandedFrame({ width: 1200, height: 700 });

  it('starts exactly on the tile and ends exactly on the frame', () => {
    expect(presentationAt(tile, camera, frame, 0)).toEqual({
      x: 50,
      y: 25,
      width: 400,
      height: 300,
      scale: 0.5,
    });
    expect(presentationAt(tile, camera, frame, 1)).toEqual({ ...frame, scale: 1 });
  });

  it('never depends on the camera at the end, so neighbours and camera stay put', () => {
    const far = { x: -3000, y: 900, zoom: 2.5 };
    expect(presentationAt(tile, far, frame, 1)).toEqual(presentationAt(tile, camera, frame, 1));
  });

  it('puts the page under the bar at screen scale', () => {
    const page = presentedPageBounds({ ...frame, scale: 1 });
    expect(page.y).toBe(frame.y + TILE_BAR_HEIGHT);
    expect(page.width).toBe(frame.width - 2);
  });

  it('uses a smaller margin on small windows', () => {
    expect(expandedFrame({ width: 600, height: 400 }).x).toBe(10);
  });
});

describe('dropped links', () => {
  it('takes the first address of a uri-list', () => {
    expect(droppedUrl(data({ 'text/uri-list': '# comment\r\nhttps://a.example/x\r\n' }))).toBe(
      'https://a.example/x',
    );
  });

  it('falls back to plain text that is a whole URL', () => {
    expect(droppedUrl(data({ 'text/plain': ' http://b.example ' }))).toBe('http://b.example/');
    expect(droppedUrl(data({ 'text/plain': 'not a link at all' }))).toBeNull();
  });

  it('refuses anything that is not http(s)', () => {
    for (const url of ['javascript:alert(1)', 'file:///c:/x', 'data:text/html,x', 'about:blank']) {
      expect(droppedUrl(data({ 'text/uri-list': url }))).toBeNull();
    }
  });

  it('only treats drags with a uri-list as links', () => {
    expect(carriesLink(['text/plain', 'text/uri-list'])).toBe(true);
    expect(carriesLink(['text/plain'])).toBe(false);
  });

  it('centres the new tile on the drop point', () => {
    expect(dropRect({ x: 0, y: 0 }, { width: 100, height: 60 })).toEqual({
      x: -50,
      y: -30,
      width: 100,
      height: 60,
    });
  });
});

describe('expanded frame by page view', () => {
  it('fills the window for a desktop page', () => {
    expect(expandedFrame({ width: 1200, height: 700 }, 'desktop')).toEqual({
      x: 20,
      y: 20,
      width: 1160,
      height: 660,
    });
  });

  it('is phone-shaped and centred for a mobile page, never narrower than phone width', () => {
    const frame = expandedFrame({ width: 1200, height: 700 }, 'mobile');
    expect(frame.height).toBe(660);
    expect(frame.width).toBeGreaterThanOrEqual(392);
    expect(frame.width).toBeLessThan(500);
    expect(frame.x + frame.width / 2).toBeCloseTo(600, 0);
  });

  it('starts below a given top, keeping the bottom margin', () => {
    const frame = expandedFrame({ width: 1280, height: 720 }, undefined, 44);
    expect(frame.y).toBe(44);
    expect(frame.y + frame.height).toBe(700);
    expect(expandedFrame({ width: 1280, height: 720 }, 'mobile', 44).y).toBe(44);
  });
});
