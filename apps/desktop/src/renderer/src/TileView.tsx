import {
  memo,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type MouseEvent,
} from 'react';
import { TILE_BAR_HEIGHT, type Tile } from '@easel/canvas-core';
import type { TilePageState } from '../../shared/ipc';
import type { FindResult } from '../../shared/ipc';
import { normalizeAddress } from '../../shared/url';
import { FindBar } from './FindBar';

export interface TileCommands {
  submitAddress(id: string, url: string): void;
  goBack(id: string): void;
  goForward(id: string): void;
  reload(id: string): void;
  focus(id: string): void;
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
}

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

/** One tile, drawn in canvas units inside the transformed world layer. */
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
}: TileViewProps) {
  const currentUrl = page?.url || tile.url || '';
  const [draft, setDraft] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // A brand-new tile starts with the cursor in its address bar.
  useEffect(() => {
    if (!tile.url) inputRef.current?.focus();
  }, [tile.url]);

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

  const hasPage = Boolean(tile.url);

  return (
    <div
      className={selected ? 'tile tile--selected' : 'tile'}
      data-tile-id={tile.id}
      style={{
        transform: `translate(${tile.x}px, ${tile.y}px)`,
        width: tile.width,
        height: tile.height,
        zIndex: stackIndex,
      }}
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
          ‹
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
          ›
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
          {page?.loading ? '×' : '↻'}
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
          className="tile__nav"
          data-interactive
          onMouseDown={keepFocus}
          onClick={() => commands.focus(tile.id)}
          aria-label="Focus"
          title="Focus (Enter)"
        >
          ⤢
        </button>
      </div>
      <div
        className="tile__body"
        data-state={
          !hasPage ? 'empty' : hibernated ? 'hibernated' : pageHidden ? 'snapshot' : 'live'
        }
      >
        {!hasPage && <span className="tile__hint">Type an address to open a page</span>}
        {hasPage && snapshot && (
          <img className="tile__snapshot" src={snapshot} alt="" draggable={false} />
        )}
        {hasPage && pageHidden && !snapshot && (
          <span className="tile__hint tile__hint--large">
            {page?.title || tile.title || displayHost(currentUrl)}
          </span>
        )}
      </div>
    </div>
  );
});
