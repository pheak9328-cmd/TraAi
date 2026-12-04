import { ChevronLeft, ChevronRight } from 'lucide-react';
import { memo, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { PrefetchLink } from '@/components/PrefetchLink';
import { shelfHeader, shelfKinds, shelfList, shelfSection, type ShelfKind } from '@/components/shelf';
import type { MusicItem, Shelf, Track } from '@/data/music/types';
import type { QueueSource } from '@/playback/queue/timeline';
import { browseHref } from './links';
import { CircleLockup, SquareLockup, TrackLockup, VideoLockup } from './Lockups';
import { playList } from './play';

// Arrow buttons (report §2): 28×52 glass pills, only ≥1000px, shown on shelf hover.
// Backdrop blur applies only while hovered so ~20 hidden arrows cost zero GPU passes.
const arrow =
  'absolute top-1/2 z-3 hidden h-13 w-7 -translate-y-1/2 place-items-center rounded-pill bg-thin-material text-secondary opacity-0 transition-[opacity,background-color,color] duration-(--duration-arrow) ease-linear hover:text-primary disabled:pointer-events-none desktop:lg:grid desktop:lg:enabled:group-hover/shelf:opacity-100 desktop:lg:group-hover/shelf:[backdrop-filter:saturate(180%)_blur(24px)]';

function renderItem(shelf: Shelf, item: MusicItem): ReactNode {
  switch (shelf.layout) {
    case 'tracks':
      return <TrackLockup item={item} />;
    case 'video':
      return <VideoLockup item={item} />;
    case 'circle':
      return <CircleLockup item={item} />;
    default:
      return <SquareLockup item={item} />;
  }
}

/**
 * A shelf's scrolling row with Apple's hover arrows (report §2), native
 * momentum scrolling on touch, and smooth mouse drag-to-scroll with inertia
 * on desktop.
 */
export function ShelfScroller({ kind, children }: { kind: ShelfKind; children: ReactNode }) {
  const list = useRef<HTMLUListElement>(null);
  const [edges, setEdges] = useState({ start: true, end: true });
  const [dragging, setDragging] = useState(false);

  const measure = useCallback(() => {
    const el = list.current;
    if (!el) return;
    const start = el.scrollLeft <= 2;
    const end = el.scrollLeft + el.clientWidth >= el.scrollWidth - 2;
    setEdges((prev) => (prev.start === start && prev.end === end ? prev : { start, end }));
  }, []);

  // At most one measurement per frame while scrolling, coalesced via rAF.
  const frame = useRef(0);
  const onScroll = useCallback(() => {
    if (frame.current) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = 0;
      measure();
    });
  }, [measure]);

  // Smooth mouse drag-to-scroll + inertia state (touch keeps native compositor scroll).
  const drag = useRef({
    active: false,
    moved: false,
    pointerId: -1,
    startX: 0,
    startScroll: 0,
    lastX: 0,
    lastTime: 0,
    velocity: 0,
    inertiaFrame: 0,
    suppressClickUntil: 0,
  });

  const stopInertia = useCallback(() => {
    if (drag.current.inertiaFrame) {
      cancelAnimationFrame(drag.current.inertiaFrame);
      drag.current.inertiaFrame = 0;
    }
  }, []);

  useEffect(() => {
    return () => {
      cancelAnimationFrame(frame.current);
      stopInertia();
    };
  }, [stopInertia]);

  useEffect(() => {
    measure();
    const el = list.current;
    if (!el) return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [measure]);

  const onPointerDown = useCallback(
    (e: React.PointerEvent<HTMLUListElement>) => {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      const el = list.current;
      if (!el || el.scrollWidth <= el.clientWidth + 2) return;
      stopInertia();
      const d = drag.current;
      d.active = true;
      d.moved = false;
      d.pointerId = e.pointerId;
      d.startX = e.clientX;
      d.startScroll = el.scrollLeft;
      d.lastX = e.clientX;
      d.lastTime = performance.now();
      d.velocity = 0;
    },
    [stopInertia],
  );

  const onPointerMove = useCallback((e: React.PointerEvent<HTMLUListElement>) => {
    const d = drag.current;
    if (!d.active || e.pointerId !== d.pointerId) return;
    const el = list.current;
    if (!el) return;
    const dx = e.clientX - d.startX;
    if (!d.moved) {
      if (Math.abs(dx) < 6) return;
      d.moved = true;
      setDragging(true);
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        /* ignore if pointer already left */
      }
    }
    el.scrollLeft = d.startScroll - dx;
    const now = performance.now();
    const dt = Math.max(1, now - d.lastTime);
    const instant = ((d.lastX - e.clientX) / dt) * 16;
    d.velocity = d.velocity * 0.6 + instant * 0.4;
    d.lastX = e.clientX;
    d.lastTime = now;
  }, []);

  const endDrag = useCallback(
    (e: React.PointerEvent<HTMLUListElement>) => {
      const d = drag.current;
      if (!d.active || e.pointerId !== d.pointerId) return;
      const el = list.current;
      const wasMoved = d.moved;
      d.active = false;
      d.moved = false;
      d.pointerId = -1;
      if (wasMoved) {
        setDragging(false);
        d.suppressClickUntil = performance.now() + 250;
        if (el) {
          try {
            if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
          } catch {
            /* ignore */
          }
          // Smooth inertia glide after releasing a mouse drag.
          let v = d.velocity;
          if (Math.abs(v) > 0.8) {
            const glide = () => {
              el.scrollLeft += v;
              v *= 0.92;
              if (Math.abs(v) > 0.4) {
                d.inertiaFrame = requestAnimationFrame(glide);
              } else {
                d.inertiaFrame = 0;
              }
            };
            d.inertiaFrame = requestAnimationFrame(glide);
          }
        }
      }
    },
    [],
  );

  const onClickCapture = useCallback((e: React.MouseEvent<HTMLUListElement>) => {
    if (performance.now() < drag.current.suppressClickUntil) {
      e.preventDefault();
      e.stopPropagation();
    }
  }, []);

  /** Pages by one viewport of columns, as Apple's arrows do. */
  const page = (direction: 1 | -1) => {
    const el = list.current;
    if (!el) return;
    stopInertia();
    const gutter = Number.parseFloat(getComputedStyle(el).paddingInlineStart) || 0;
    el.scrollBy({ left: direction * (el.clientWidth - gutter * 2), behavior: 'smooth' });
  };

  return (
    <div className="group/shelf relative">
      <button
        className={`${arrow} left-1.5`}
        aria-label="Previous Page"
        disabled={edges.start}
        onClick={() => page(-1)}
      >
        <ChevronLeft size={20} strokeWidth={2.4} />
      </button>
      <ul
        ref={list}
        className={`${shelfList} ${shelfKinds[kind]}${dragging ? ' cursor-grabbing snap-none' : ' desktop:lg:cursor-grab'}`}
        onScroll={onScroll}
        onWheel={stopInertia}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onClickCapture={onClickCapture}
      >
        {children}
      </ul>
      <button
        className={`${arrow} right-1.5`}
        aria-label="Next Page"
        disabled={edges.end}
        onClick={() => page(1)}
      >
        <ChevronRight size={20} strokeWidth={2.4} />
      </button>
    </div>
  );
}

/** A shelf's title, a link with a chevron when there's a page behind it. */
const ShelfTitle = memo(function ShelfTitle({ title, to }: { title: string; to?: string | null }) {
  return (
    <div className={shelfHeader}>
      <h2 className="type-title-2-emphasized">
        {to ? (
          <PrefetchLink to={to} className="group/title inline-flex items-center gap-0.5">
            {title}
            <ChevronRight size={18} strokeWidth={2.6} className="text-secondary group-hover/title:text-primary" />
          </PrefetchLink>
        ) : (
          title
        )}
      </h2>
    </div>
  );
});

export const trackItem = (track: Track): MusicItem => ({
  kind: 'song',
  id: track.videoId,
  title: track.title,
  subtitle: track.album?.name ?? '',
  artists: track.artists,
  album: track.album,
  thumbnail: track.thumbnail,
  wide: false,
  durationSec: track.durationSec,
  explicit: track.explicit,
});

/**
 * Songs in four rows, as the phone's Top Songs and Recently Played: any one
 * plays the whole shelf from there.
 */
export const TrackShelf = memo(function TrackShelf({
  title,
  to,
  tracks,
  source,
}: {
  title: string;
  to?: string | null;
  tracks: Track[];
  source: QueueSource;
}) {
  return (
    <section className={shelfSection} aria-label={title}>
      <ShelfTitle title={title} to={to} />
      <ShelfScroller key={tracks.length} kind="tracks">
        {tracks.map((track, i) => (
          <li key={track.videoId}>
            <TrackLockup item={trackItem(track)} onPlay={() => playList(tracks, i, { source })} />
          </li>
        ))}
      </ShelfScroller>
    </section>
  );
});

/** A titled horizontal shelf (report §2): grid columns per breakpoint, smooth drag/swipe, hover arrows. */
export const ShelfView = memo(function ShelfView({ shelf }: { shelf: Shelf }) {
  return (
    <section className={shelfSection} aria-label={shelf.title}>
      <ShelfTitle title={shelf.title} to={shelf.seeAll ? browseHref(shelf.seeAll) : null} />
      <ShelfScroller key={shelf.items.length} kind={shelf.layout}>
        {shelf.items.map((item, i) => (
          <li key={`${item.id}-${i}`}>{renderItem(shelf, item)}</li>
        ))}
      </ShelfScroller>
    </section>
  );
});

/** Shelves in order, each its own section. */
export const Shelves = memo(function Shelves({ shelves }: { shelves: Shelf[] }) {
  return (
    <>
      {shelves.map((shelf, i) => (
        <ShelfView key={`${shelf.title}-${i}`} shelf={shelf} />
      ))}
    </>
  );
});
