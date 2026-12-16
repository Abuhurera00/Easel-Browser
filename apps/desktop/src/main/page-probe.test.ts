import { describe, expect, it } from 'vitest';
import { escapeLeavesExpanded, parseProbe, pickDragSource, type ProbeState } from './page-probe';

const state = (patch: Partial<ProbeState> = {}): ProbeState => ({
  escapes: 0,
  escapeHandled: false,
  dragAt: 0,
  dragUrl: '',
  ...patch,
});

describe('parseProbe', () => {
  it('reads a well-formed probe and refuses anything else', () => {
    expect(parseProbe(JSON.stringify(state({ escapes: 2 })))).toEqual(state({ escapes: 2 }));
    expect(parseProbe(null)).toBeNull();
    expect(parseProbe('{"escapes":"2"}')).toBeNull();
    expect(parseProbe('not json')).toBeNull();
  });
});

describe('escapeLeavesExpanded', () => {
  it('leaves when the page saw Escape and did not handle it', () => {
    expect(escapeLeavesExpanded(state({ escapes: 1 }), 0)).toBe(true);
  });

  it('stays when the page handled Escape or stopped it', () => {
    expect(escapeLeavesExpanded(state({ escapes: 1, escapeHandled: true }), 0)).toBe(false);
    expect(escapeLeavesExpanded(state({ escapes: 3 }), 3)).toBe(false);
  });

  it('leaves when the page has no probe yet', () => {
    expect(escapeLeavesExpanded(null, 0)).toBe(true);
  });
});

describe('pickDragSource', () => {
  const now = 100_000;
  it('prefers the most recent drag that carried this URL', () => {
    const picked = pickDragSource(
      [
        { id: 'a', state: state({ dragAt: now - 50, dragUrl: 'https://x.test/' }) },
        { id: 'b', state: state({ dragAt: now - 10, dragUrl: 'https://other.test/' }) },
        { id: 'c', state: state({ dragAt: now - 900, dragUrl: 'https://x.test/' }) },
      ],
      'https://x.test/',
      now,
    );
    expect(picked).toBe('a');
  });

  it('falls back to the most recent drag, and ignores old or missing ones', () => {
    expect(
      pickDragSource(
        [
          { id: 'a', state: state({ dragAt: now - 20, dragUrl: '' }) },
          { id: 'b', state: null },
        ],
        'https://x.test/',
        now,
      ),
    ).toBe('a');
    expect(
      pickDragSource([{ id: 'a', state: state({ dragAt: 1, dragUrl: 'x' }) }], 'x', now),
    ).toBeNull();
  });
});
