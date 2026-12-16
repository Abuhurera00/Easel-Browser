import { useState, type ReactNode } from 'react';

interface FaviconProps {
  src: string | undefined;
  className: string;
  /** Shown when there is no icon, or it fails to load. */
  fallback: ReactNode;
}

/** A site icon that falls back quietly instead of showing a broken image. */
export function Favicon({ src, className, fallback }: FaviconProps) {
  const [failed, setFailed] = useState<string | null>(null);
  if (!src || failed === src) return <>{fallback}</>;
  return (
    <img className={className} src={src} alt="" draggable={false} onError={() => setFailed(src)} />
  );
}
