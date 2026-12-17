'use client';

import { useRef, useState } from 'react';

const base = process.env.NEXT_PUBLIC_BASE_PATH ?? '';

export function Demo() {
  const video = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<'idle' | 'playing' | 'ended' | 'error'>('idle');

  const play = () => {
    const element = video.current;
    if (!element) return;
    element.currentTime = 0;
    element.play().then(
      () => setState('playing'),
      () => setState('error'),
    );
  };

  return (
    <section className="demo" aria-label="Easel demo video">
      <video
        ref={video}
        poster={`${base}/media/easel-demo-poster.jpg`}
        preload="metadata"
        playsInline
        controls={state === 'playing'}
        onEnded={() => setState('ended')}
        onError={() => setState('error')}
        aria-label="A short film of Easel: pages open as tiles on one canvas"
      >
        <source src={`${base}/media/easel-demo.mp4`} type="video/mp4" />
      </video>
      {state !== 'playing' && state !== 'error' && (
        <button className="play" type="button" onClick={play}>
          <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
            <path
              d="M3 1.8v8.4a.6.6 0 0 0 .9.52l7-4.2a.6.6 0 0 0 0-1.04l-7-4.2A.6.6 0 0 0 3 1.8Z"
              fill="currentColor"
            />
          </svg>
          {state === 'ended' ? 'Watch again' : 'Play demo'}
        </button>
      )}
      {state === 'error' && (
        <p className="demo-error">
          The video didn’t load. <a href={`${base}/media/easel-demo.mp4`}>Open it directly</a>.
        </p>
      )}
    </section>
  );
}
