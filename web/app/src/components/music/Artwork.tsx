import { memo, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { sizedArtwork } from '@/lib/artwork';

interface ArtworkProps {
  src: string | null;
  /** The CSS pixel width it renders at, so the CDN is asked for that size (prompt §3). */
  displayWidth: number;
  /** width / height. */
  aspect?: number;
  radius?: CSSProperties['borderRadius'];
  className?: string;
  /** Eager for above-the-fold heroes; lazy everywhere else. */
  eager?: boolean;
}

const frame = 'relative isolate w-full overflow-hidden bg-joe artwork-stroke [contain:layout_paint]';

/**
 * Fixed-aspect artwork: a neutral placeholder until the image decodes, then a
 * crisp 150ms fade (instant when already cached in memory/SW so scrolling back
 * never flashes gray).
 */
export const Artwork = memo(function Artwork({ src, displayWidth, aspect = 1, radius, className, eager }: ArtworkProps) {
  const imgRef = useRef<HTMLImageElement>(null);
  const [loaded, setLoaded] = useState(false);
  // googleusercontent answers bursts with 429 (lib/artwork.ts). A failed load
  // is retried once after a pause, then falls back to YouTube's own URL.
  const [attempt, setAttempt] = useState(0);
  const sized = src ? sizedArtwork(src, displayWidth, aspect) : null;
  const url = attempt >= 2 || sized === src ? src : sized;

  // Already-cached artwork (browser memory or Service Worker) paints immediately with zero fade flash.
  useLayoutEffect(() => {
    const img = imgRef.current;
    if (img && img.complete && img.naturalWidth > 0) {
      setLoaded(true);
    } else {
      setLoaded(false);
    }
  }, [url, attempt]);

  return (
    <div
      className={className ? `${frame} ${className}` : frame}
      style={{ aspectRatio: String(aspect), borderRadius: radius }}
    >
      {url && (
        <img
          ref={imgRef}
          key={`${url}#${attempt}`}
          className="absolute inset-0 size-full object-cover opacity-0 transition-opacity duration-150 ease-out data-loaded:opacity-100"
          data-loaded={loaded || undefined}
          src={url}
          alt=""
          // googleusercontent throttles hotlinked images (429) by Referer;
          // without one every artwork on a page loads (measured on Artist).
          referrerPolicy="no-referrer"
          loading={eager ? 'eager' : 'lazy'}
          decoding="async"
          draggable={false}
          onLoad={() => setLoaded(true)}
          onError={() => {
            if (attempt === 0) setTimeout(() => setAttempt(1), 1500);
            else if (attempt === 1 && url !== src) setAttempt(2);
          }}
        />
      )}
    </div>
  );
});
