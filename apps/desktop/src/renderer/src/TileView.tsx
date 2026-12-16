import {
  memo,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type KeyboardEvent,
  type MouseEvent,
} from 'react';
import { TILE_BAR_HEIGHT, type Rect, type Tile } from '@easel/canvas-core';
import type { TilePageState } from '../../shared/ipc';
import type { FindResult } from '../../shared/ipc';
import { normalizeAddress } from '../../shared/url';
import { FindBar } from './FindBar';
import { Favicon } from './Favicon';
import { Icon } from './Icons';
import { prefersReducedMotion, type Presentation } from './presentation';

export interface TileCommands {
  submitAddress(id: string, url: string): void;
  goBack(id: string): void;
  goForward(id: string): void;
  reload(id: string): void;
  /** Expand the tile over the canvas, or put it back. */
  toggleExpand(id: string): void;
  /** Switch the page between desktop and mobile layout. */
  toggleView(id: string): void;
  find(id: string, text: string, options: { forward: boolean; findNext: boolean }): void;
  closeFind(id: string): void;
}

interface TileViewProps {
  tile: Tile;
  page: TilePageState | undefined;
  selected: boolean;
  /** The live page is hidden (zoomed out too far, covered or offscreen). */
  pageHidden: boolean;
  /** Last picture of the page, shown while the live page is hidden. */
  snapshot: string | undefined;
  /** The page is unloaded to save memory; it reloads when it comes back into view. */
  hibernated: boolean;
  /** Find-in-page is open; `findResult` is its latest count. */
  finding: boolean;
  findResult: FindResult | undefined;
  /** Position in the stack; higher is on top. */
  stackIndex: number;
  commands: TileCommands;
  /** Drawn outside the board (expanded or on its way), instead of at its canvas position. */
  presentation?: Presentation | undefined;
  /** The expanded state is on (the control reads Restore). */
  expanded?: boolean;
  /** Just opened from this rect (canvas units): it moves out of it into place. */
  arriveFrom?: Rect | undefined;
}

const ARRIVE_MS = 340;

function displayHost(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

/** Clicking a nav button should not pull keyboard focus away from the canvas. */
function keepFocus(event: MouseEvent) {
  event.preventDefault();
}

type BodyState = 'empty' | 'failed' | 'hibernated' | 'snapshot' | 'live';

/** One tile, drawn in canvas units inside the transformed world layer (or presented). */
export const TileView = memo(function TileView({
  tile,
  page,
  selected,
  pageHidden,
  snapshot,
  hibernated,
  finding,
  findResult,
  stackIndex,
  commands,
  presentation,
  expanded = false,
  arriveFrom,
}: TileViewProps) {
  const currentUrl = page?.url || tile.url || '';
  const [draft, setDraft] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  /** Where the tile was when it mounted, for the arrival motion. */
  const arrival = useRef({ from: arriveFrom, x: tile.x, y: tile.y });

  // A brand-new tile starts with the cursor in its address bar.
  useEffect(() => {
    if (!tile.url) inputRef.current?.focus();
  }, [tile.url]);

  // A tile opened from a link grows out of its source and moves to its own place.
  useLayoutEffect(() => {
    const { from, x, y } = arrival.current;
    const element = rootRef.current;
    if (!from || !element || prefersReducedMotion()) return;
    element.animate(
      [
        { transform: `translate(${from.x}px, ${from.y}px) scale(0.86)`, opacity: 0 },
        { opacity: 1, offset: 0.35 },
        { transform: `translate(${x}px, ${y}px) scale(1)`, opacity: 1 },
      ],
      { duration: ARRIVE_MS, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
    );
  }, []);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const url = normalizeAddress(draft ?? currentUrl);
    if (!url) return;
    commands.submitAddress(tile.id, url);
    setDraft(null);
    inputRef.current?.blur();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') {
      setDraft(null);
      event.currentTarget.blur();
    }
  }

  const mobile = tile.view === 'mobile';
  const hasPage = Boolean(tile.url);
  const error = page?.error ?? null;
  const bodyState: BodyState = !hasPage
    ? 'empty'
    : error
      ? 'failed'
      : hibernated
        ? 'hibernated'
        : pageHidden
          ? 'snapshot'
          : 'live';
  const loading = hasPage && !error && (page?.loading ?? true);
  // Until the page reports a title, the address says more than "New tile".
  const title = page?.title || (tile.title !== 'New tile' ? tile.title : '');
  const host = displayHost(currentUrl);

  const classes = ['tile'];
  if (selected) classes.push('tile--selected');
  if (presentation) classes.push('tile--presented');
  if (arriveFrom) classes.push('tile--arriving');
  const style: CSSProperties = presentation
    ? {
        transform: `translate(${presentation.x}px, ${presentation.y}px) scale(${presentation.scale})`,
        width: presentation.width,
        height: presentation.height,
      }
    : {
        transform: `translate(${tile.x}px, ${tile.y}px)`,
        width: tile.width,
        height: tile.height,
        zIndex: stackIndex,
      };

  return (
    <div
      ref={rootRef}
      className={classes.join(' ')}
      data-tile-id={tile.id}
      data-expanded={expanded ? 'true' : undefined}
      style={style}
    >
      <div className="tile__bar" style={{ height: TILE_BAR_HEIGHT }}>
        <button
          type="button"
          className="tile__nav"
          data-interactive
          onMouseDown={keepFocus}
          disabled={!page?.canGoBack}
          onClick={() => commands.goBack(tile.id)}
          aria-label="Back"
          title="Back"
        >
          <Icon name="back" />
        </button>
        <button
          type="button"
          className="tile__nav"
          data-interactive
          onMouseDown={keepFocus}
          disabled={!page?.canGoForward}
          onClick={() => commands.goForward(tile.id)}
          aria-label="Forward"
          title="Forward"
        >
          <Icon name="forward" />
        </button>
        <button
          type="button"
          className="tile__nav"
          data-interactive
          onMouseDown={keepFocus}
          disabled={!hasPage}
          onClick={() => commands.reload(tile.id)}
          aria-label="Reload"
          title="Reload"
        >
          <Icon name={page?.loading ? 'stop' : 'reload'} />
        </button>
        {finding ? (
          <FindBar
            result={findResult}
            onSearch={(text, options) => commands.find(tile.id, text, options)}
            onClose={() => commands.closeFind(tile.id)}
          />
        ) : (
          <form className="tile__address" onSubmit={handleSubmit}>
            <input
              ref={inputRef}
              data-interactive
              className="tile__input"
              value={draft ?? currentUrl}
              placeholder="Search or enter address"
              spellCheck={false}
              aria-label="Address"
              onChange={(event) => setDraft(event.target.value)}
              onFocus={(event) => event.currentTarget.select()}
              onBlur={() => setDraft(null)}
              onKeyDown={handleKeyDown}
            />
          </form>
        )}
        <button
          type="button"
          className="tile__nav tile__view"
          data-interactive
          data-view={mobile ? 'mobile' : 'desktop'}
          onMouseDown={keepFocus}
          onClick={() => commands.toggleView(tile.id)}
          aria-label={mobile ? 'Desktop view' : 'Mobile view'}
          title={mobile ? 'Switch to desktop view' : 'Switch to mobile view'}
        >
          <Icon name={mobile ? 'desktop' : 'mobile'} />
        </button>
        <button
          type="button"
          className="tile__nav"
          data-interactive
          onMouseDown={keepFocus}
          onClick={() => commands.toggleExpand(tile.id)}
          aria-label={expanded ? 'Restore' : 'Expand'}
          aria-pressed={expanded}
          title={expanded ? 'Restore (Esc)' : 'Expand (Enter)'}
        >
          <Icon name={expanded ? 'restore' : 'expand'} />
        </button>
      </div>
      <div
        className="tile__body"
        data-state={bodyState}
        data-loading={loading ? 'true' : undefined}
      >
        {bodyState === 'empty' && (
          <div className="tile__notice">
            <span className="tile__notice-title">New tile</span>
            <span className="tile__notice-text">Type an address or a search above.</span>
          </div>
        )}
        {hasPage && snapshot && bodyState !== 'failed' && (
          <img className="tile__snapshot" src={snapshot} alt="" draggable={false} />
        )}
        {bodyState === 'failed' && (
          <div className="tile__notice tile__notice--failed" role="status">
            <Icon name="alert" size={20} />
            <span className="tile__notice-title">This page didn’t load</span>
            <span className="tile__notice-text">
              {host} · {error}
            </span>
            <button
              type="button"
              className="small-button"
              data-interactive
              onClick={() => commands.reload(tile.id)}
            >
              Try again
            </button>
          </div>
        )}
        {hasPage && !snapshot && bodyState !== 'failed' && bodyState !== 'live' && (
          <div className="tile__notice tile__notice--loading">
            <Favicon
              src={page?.faviconUrl ?? tile.faviconUrl}
              className="tile__notice-icon"
              fallback={<span className="tile__notice-icon tile__notice-icon--empty" />}
            />
            <span className="tile__notice-title">{title || host}</span>
            <span className="tile__notice-text">{loading ? `Loading ${host}…` : host}</span>
            {loading && <span className="tile__progress" aria-hidden />}
          </div>
        )}
        {bodyState === 'hibernated' && (
          <span
            className="tile__badge"
            title="Asleep to save memory. It wakes when you bring it into view."
          >
            <Icon name="moonSmall" size={12} />
            Asleep
          </span>
        )}
      </div>
    </div>
  );
});
