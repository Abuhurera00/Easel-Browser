import type { Tile } from '@easel/canvas-core';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import type { HistoryEntry } from '../../shared/ipc';
import { normalizeAddress } from '../../shared/url';

export type PaletteChoice = { kind: 'tile'; id: string } | { kind: 'open'; url: string };

interface PaletteItem {
  key: string;
  label: string;
  detail: string;
  choice: PaletteChoice;
  /** Picture shown in the preview pane. */
  snapshot?: string | undefined;
  faviconUrl?: string | undefined;
}

interface CommandPaletteProps {
  tiles: readonly Tile[];
  snapshots: ReadonlyMap<string, string>;
  onChoose(choice: PaletteChoice): void;
  onClose(): void;
}

function matches(text: string, words: readonly string[]): boolean {
  const lower = text.toLowerCase();
  return words.every((word) => lower.includes(word));
}

/** Ctrl+K: jump to an open tile, reopen something from history, or go to an address. */
export function CommandPalette({ tiles, snapshots, onChoose, onClose }: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      void window.easel.history.search(query).then((entries) => {
        if (!cancelled) setHistory(entries);
      });
    }, 80);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query]);

  const items = useMemo<PaletteItem[]>(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const result: PaletteItem[] = [];
    const openUrls = new Set<string>();
    for (const tile of [...tiles].reverse()) {
      if (tile.url) openUrls.add(tile.url);
      if (!matches(`${tile.title} ${tile.url ?? ''}`, words)) continue;
      result.push({
        key: `tile:${tile.id}`,
        label: tile.title || tile.url || 'New tile',
        detail: tile.url ? `Open tile · ${tile.url}` : 'Open tile',
        choice: { kind: 'tile', id: tile.id },
        snapshot: snapshots.get(tile.id),
        faviconUrl: tile.faviconUrl,
      });
    }
    for (const entry of history) {
      if (openUrls.has(entry.url)) continue;
      result.push({
        key: `history:${entry.url}`,
        label: entry.title || entry.url,
        detail: `History · ${entry.url}`,
        choice: { kind: 'open', url: entry.url },
      });
    }
    const address = query.trim() ? normalizeAddress(query) : null;
    if (address) {
      const isSearch = !/^\s*(https?:\/\/|[^\s]+\.[^\s]+)/i.test(query);
      result.push({
        key: `open:${address}`,
        label: isSearch ? `Search for “${query.trim()}”` : `Go to ${address}`,
        detail: 'New tile',
        choice: { kind: 'open', url: address },
      });
    }
    return result;
  }, [query, tiles, snapshots, history]);

  const selectedIndex = Math.min(active, Math.max(0, items.length - 1));
  const selected = items[selectedIndex];

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActive((selectedIndex + 1) % Math.max(1, items.length));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((selectedIndex - 1 + items.length) % Math.max(1, items.length));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (selected) onChoose(selected.choice);
    }
  }

  return (
    <div className="palette-backdrop" onPointerDown={onClose}>
      <div
        className="palette"
        role="dialog"
        aria-label="Command palette"
        onPointerDown={(event) => event.stopPropagation()}
      >
        <input
          ref={inputRef}
          className="palette__input"
          value={query}
          placeholder="Search tiles and history, or enter an address"
          aria-label="Search tiles and history"
          aria-controls="palette-results"
          aria-activedescendant={selected ? `palette-${selectedIndex}` : undefined}
          spellCheck={false}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
          }}
          onKeyDown={handleKeyDown}
        />
        <div className="palette__body">
          <ul className="palette__results" id="palette-results" role="listbox">
            {items.map((item, index) => (
              <li
                key={item.key}
                id={`palette-${index}`}
                role="option"
                aria-selected={index === selectedIndex}
                className={
                  index === selectedIndex ? 'palette__item palette__item--active' : 'palette__item'
                }
                onPointerMove={() => setActive(index)}
                onClick={() => onChoose(item.choice)}
              >
                {item.faviconUrl ? (
                  <img className="palette__icon" src={item.faviconUrl} alt="" />
                ) : (
                  <span className="palette__icon palette__icon--empty" />
                )}
                <span className="palette__text">
                  <span className="palette__label">{item.label}</span>
                  <span className="palette__detail">{item.detail}</span>
                </span>
              </li>
            ))}
            {items.length === 0 && <li className="palette__empty">Nothing found</li>}
          </ul>
          <div className="palette__preview" aria-hidden>
            {selected?.snapshot ? (
              <img src={selected.snapshot} alt="" />
            ) : (
              <span className="palette__preview-text">{selected?.detail ?? ''}</span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
