import { useEffect, useRef, useState } from 'react';
import { ExternalLink, Link2, Play, RotateCcw, Search } from 'lucide-react';
import { useNavigate, useParams } from 'react-router';
import { PageHeader } from '@/components/PageHeader';
import { Artwork } from '@/components/music/Artwork';
import { playTrack } from '@/components/music/play';
import { fetchTrackById, parseYoutubeLink, toMusicItem, type OpenTrackMeta } from '@/data/music/openLink';

function clock(seconds: number | null): string {
  if (!seconds) return '';
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/**
 * "ដាក់ Link" (/open/:id): a song opened from a pasted YouTube link. It streams
 * through the same IFrame player as everything else — the app plays it, it does
 * not download it.
 */
export default function OpenPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const [meta, setMeta] = useState<OpenTrackMeta | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [value, setValue] = useState('');
  const played = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setMeta(null);
    setError(null);
    played.current = null;

    fetchTrackById(id)
      .then((result) => {
        if (cancelled) return;
        setMeta(result);
        if (played.current !== result.videoId) {
          played.current = result.videoId;
          playTrack(toMusicItem(result), null, { title: 'ដាក់ Link', type: 'other' });
        }
      })
      .catch((cause: unknown) => {
        if (!cancelled) setError(cause instanceof Error ? cause.message : String(cause));
      });

    return () => {
      cancelled = true;
    };
  }, [id]);

  const open = (raw: string) => {
    const videoId = parseYoutubeLink(raw);
    if (!videoId) {
      setError('Link នេះមិនមែនជា link YouTube ទេ');
      return;
    }
    setError(null);
    navigate(`/open/${videoId}`);
  };

  return (
    <>
      <PageHeader title="ដាក់ Link" />

      <div className="mx-(--body-gutter) mt-3 mb-8">
        <p className="type-callout text-secondary">
          ដាក់ link វីដេអូ YouTube ឬ YouTube Music (ឧ. <span className="text-key">https://youtu.be/…</span>) ហើយ Traspotify
          បើកបទនោះឱ្យចាក់ភ្លាម។
        </p>
        <form
          className="mt-4 flex max-w-[640px] items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            open(value);
          }}
        >
          <label className="sr-only" htmlFor="open-link">
            Link YouTube
          </label>
          <div className="relative flex-1">
            <Link2 className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-tertiary" />
            <input
              id="open-link"
              value={value}
              onChange={(event) => setValue(event.target.value)}
              placeholder="https://www.youtube.com/watch?v=…"
              className="w-full rounded-full border border-quinary bg-quinary py-2.5 pr-4 pl-9 type-body text-key outline-none focus:border-key"
              inputMode="url"
              autoComplete="off"
            />
          </div>
          <button
            type="submit"
            className="rounded-full bg-key-bg px-5 py-2.5 type-callout-emphasized text-white hover:opacity-90"
          >
            បើក
          </button>
        </form>
      </div>

      {error && (
        <div className="mx-(--body-gutter) rounded-[12px] bg-quinary p-5">
          <p className="type-callout text-key">⚠️ {error}</p>
          <button
            onClick={() => navigate(0)}
            className="mt-3 inline-flex items-center gap-2 rounded-full border border-quinary bg-quaternary px-4 py-2 type-callout"
          >
            <RotateCcw className="size-4" /> សាកល្បងម្ដងទៀត
          </button>
        </div>
      )}

      {!meta && !error && (
        <div className="mx-(--body-gutter) flex items-center gap-3 type-callout text-secondary">
          <span className="size-4 animate-spin rounded-full border-2 border-quinary border-t-key" />
          កំពុងបើកបទ…
        </div>
      )}

      {meta && (
        <div className="mx-(--body-gutter) flex max-w-[640px] flex-col gap-5">
          <div className="flex items-center gap-4">
            <div className="w-[120px] shrink-0">
              <Artwork src={meta.thumbnail} displayWidth={120} radius="var(--radius-artwork-small)" eager />
            </div>
            <div className="min-w-0">
              <h2 className="line-clamp-2 type-title-2-emphasized">{meta.title}</h2>
              <p className="truncate type-callout text-secondary">
                {[meta.artist, meta.album, clock(meta.durationSec)].filter(Boolean).join(' · ')}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => playTrack(toMusicItem(meta), null, { title: 'ដាក់ Link', type: 'other' })}
              className="inline-flex items-center gap-2 rounded-full bg-key-bg px-5 py-2.5 type-callout-emphasized text-white hover:opacity-90"
            >
              <Play className="size-4" /> ចាក់ពេលនេះ
            </button>
            <button
              onClick={() => navigate(`/search?q=${encodeURIComponent(`${meta.title} ${meta.artist}`.trim())}`)}
              className="inline-flex items-center gap-2 rounded-full border border-quinary bg-quaternary px-5 py-2.5 type-callout"
            >
              <Search className="size-4" /> ស្វែងរកក្នុង Traspotify
            </button>
            <a
              href={`https://music.youtube.com/watch?v=${meta.videoId}`}
              target="_blank"
              rel="noreferrer noopener"
              className="inline-flex items-center gap-2 rounded-full border border-quinary bg-quaternary px-5 py-2.5 type-callout"
            >
              <ExternalLink className="size-4" /> បើកក្នុង YouTube Music
            </a>
          </div>

          <p className="type-footnote text-tertiary">
            បទនេះចាក់តាម YouTube player ផ្លូវការ — Traspotify មិនទាញយកឯកសារសំឡេងទេ។
          </p>
        </div>
      )}
    </>
  );
}
