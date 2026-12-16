import { useEffect, useState } from 'react';
import type { UpdateStatus } from '../../shared/ipc';
import { Icon } from './Icons';

/** Small card in the bottom-left corner when a new version is on its way or ready. */
export function UpdateBanner() {
  const api = window.easel.updates;
  const [status, setStatus] = useState<UpdateStatus>({ state: 'idle' });
  const [dismissed, setDismissed] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void api.current().then((current) => {
      if (active) setStatus(current);
    });
    const off = api.onStatus(setStatus);
    return () => {
      active = false;
      off();
    };
  }, [api]);

  if (status.state === 'idle' || dismissed === `${status.state}:${status.version}`) return null;

  const text =
    status.state === 'ready'
      ? `Easel ${status.version} is ready to install.`
      : status.state === 'downloading'
        ? `Downloading Easel ${status.version}… ${status.percent}%`
        : `Easel ${status.version} is available.`;

  return (
    <div className="update-banner" role="status">
      <span>{text}</span>
      {status.state !== 'downloading' && (
        <button type="button" className="update-banner__action" onClick={() => api.act()}>
          {status.state === 'ready' ? 'Restart to update' : 'Download'}
        </button>
      )}
      {status.state !== 'downloading' && (
        <button
          type="button"
          className="update-banner__dismiss"
          aria-label="Later"
          title="Later"
          onClick={() => setDismissed(`${status.state}:${status.version}`)}
        >
          <Icon name="close" />
        </button>
      )}
    </div>
  );
}
