import type { MusicItem } from '@/data/music/types';

/**
 * "ដាក់ Link" — a listener pastes a YouTube / YouTube Music link and Traspotify
 * opens that song in the player.
 *
 * Only the video id is taken from the link: the song itself is streamed by the
 * page through the official YouTube IFrame player, exactly like every other
 * track in the app. Nothing is downloaded.
 */

const ID = /^[A-Za-z0-9_-]{11}$/;

/** The 11-character video id inside any YouTube link (or a bare id). */
export function parseYoutubeLink(raw: string): string | null {
  const text = (raw || '').trim();
  if (!text) return null;
  if (ID.test(text)) return text;

  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }

  const host = url.hostname.replace(/^www\.|^m\.|^music\./, '').toLowerCase();
  if (host !== 'youtube.com' && host !== 'youtu.be' && host !== 'youtube-nocookie.com') return null;

  const v = url.searchParams.get('v');
  if (v && ID.test(v)) return v;

  const segments = url.pathname.split('/').filter(Boolean);
  // youtu.be/<id>, /shorts/<id>, /embed/<id>, /live/<id>, /v/<id>
  const last = segments[segments.length - 1];
  if (last && ID.test(last)) return last;

  return null;
}

export interface OpenTrackMeta {
  videoId: string;
  title: string;
  artist: string;
  album: string;
  durationSec: number | null;
  thumbnail: string | null;
}

/** Track metadata for a video id, from the Traspotify Track API. */
export async function fetchTrackById(videoId: string): Promise<OpenTrackMeta> {
  const response = await fetch(`/api/song?id=${encodeURIComponent(videoId)}`);
  if (!response.ok) throw new Error(`Track API answered ${response.status}`);
  const data: unknown = await response.json();
  const track = (data as { track?: Record<string, unknown> | null }).track;
  if (!track) throw new Error('Track not found');

  return {
    videoId: String(track.id ?? videoId),
    title: String(track.title ?? 'Unknown track'),
    artist: String(track.artist ?? ''),
    album: String(track.album ?? ''),
    durationSec: typeof track.duration === 'number' && track.duration > 0 ? track.duration : null,
    thumbnail: typeof track.thumbnail === 'string' ? track.thumbnail : null,
  };
}

/** The same track as a playable search item, so the player treats it like any other song. */
export function toMusicItem(meta: OpenTrackMeta): MusicItem {
  return {
    kind: 'song',
    id: meta.videoId,
    title: meta.title,
    subtitle: [meta.artist, meta.album].filter(Boolean).join(' · '),
    artists: meta.artist ? [{ name: meta.artist, id: null }] : [],
    album: meta.album ? { name: meta.album, id: null } : null,
    thumbnail: meta.thumbnail,
    wide: false,
    durationSec: meta.durationSec,
    explicit: false,
  };
}
