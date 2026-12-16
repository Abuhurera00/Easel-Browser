import { useEffect, useState } from 'react';
import type { DownloadItemInfo } from '../../shared/ipc';
import { Icon } from './Icons';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB'];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(value < 10 ? 1 : 0)} ${units[unit]}`;
}

function describe(item: DownloadItemInfo): string {
  switch (item.state) {
    case 'progressing':
      return item.totalBytes > 0
        ? `${formatBytes(item.receivedBytes)} of ${formatBytes(item.totalBytes)}`
        : formatBytes(item.receivedBytes);
    case 'completed':
      return formatBytes(item.totalBytes || item.receivedBytes);
    case 'cancelled':
      return 'Cancelled';
    case 'interrupted':
      return 'Failed';
  }
}

interface DownloadsProps {
  open: boolean;
  onOpenChange(open: boolean): void;
}

/** Downloads button (bottom right) and its panel. */
export function Downloads({ open, onOpenChange }: DownloadsProps) {
  const api = window.easel.downloads;
  const [items, setItems] = useState<DownloadItemInfo[]>([]);

  useEffect(() => {
    let active = true;
    void api.list().then((existing) => {
      if (active) setItems(existing);
    });
    const off = api.onUpdate((item) => {
      setItems((current) => {
        const index = current.findIndex((other) => other.id === item.id);
        if (index === -1) return [...current, item];
        const next = [...current];
        next[index] = item;
        return next;
      });
    });
    return () => {
      active = false;
      off();
    };
  }, [api]);

  const active = items.filter((item) => item.state === 'progressing').length;
  if (items.length === 0) return null;

  return (
    <div className="downloads">
      {open && (
        <div className="downloads__panel" role="dialog" aria-label="Downloads">
          <div className="downloads__header">
            <span className="downloads__title">Downloads</span>
            {items.some((item) => item.state !== 'progressing') && (
              <button
                type="button"
                className="downloads__clear"
                onClick={() => {
                  api.clearFinished();
                  const remaining = items.filter((item) => item.state === 'progressing');
                  setItems(remaining);
                  // Nothing left to show: close the panel, which also brings pages back.
                  if (remaining.length === 0) onOpenChange(false);
                }}
              >
                Clear
              </button>
            )}
          </div>
          <ul className="downloads__list">
            {[...items].reverse().map((item) => {
              const percent =
                item.totalBytes > 0 ? Math.round((item.receivedBytes / item.totalBytes) * 100) : 0;
              return (
                <li key={item.id} className="download" data-state={item.state}>
                  <div className="download__name" title={item.url}>
                    {item.filename}
                  </div>
                  <div className="download__meta">{describe(item)}</div>
                  {item.state === 'progressing' && (
                    <div className="download__bar">
                      <div className="download__fill" style={{ width: `${percent}%` }} />
                    </div>
                  )}
                  <div className="download__actions">
                    {item.state === 'progressing' && (
                      <button type="button" onClick={() => api.cancel(item.id)}>
                        Cancel
                      </button>
                    )}
                    {item.state === 'completed' && (
                      <button type="button" onClick={() => api.showInFolder(item.id)}>
                        Show in folder
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      <button
        type="button"
        className="icon-button downloads__button"
        aria-label={`Downloads${active ? `, ${active} in progress` : ''}`}
        aria-expanded={open}
        title="Downloads"
        onClick={() => onOpenChange(!open)}
      >
        <Icon name="download" />
        {active > 0 && <span className="downloads__badge">{active}</span>}
      </button>
    </div>
  );
}
