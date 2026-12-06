/**
 * Traspotify Track API (v1)
 * ---------------------------------------------------------------------------
 * One small, stable JSON API that any client (our Telegram bot, the Android
 * app, partners) can call to search the Traspotify catalogue and hand a track
 * back to the listener.
 *
 *   GET /api/song                          -> API description
 *   GET /api/song?q=<text>&limit=5         -> search the catalogue
 *   GET /api/song?id=<videoId>             -> one track's metadata
 *   GET /api/song?id=<videoId>&mode=link   -> metadata + play / download links
 *   GET /api/song?id=<videoId>&mode=file   -> the track audio (only when the
 *                                             track exists in the Traspotify
 *                                             licensed library)
 *
 * Design notes
 * - Catalogue lookups talk to YouTube Music's public InnerTube endpoint the
 *   same way the web player does, from the server, so no browser extension and
 *   no user session are involved.
 * - When YOUTUBE_API_KEY is set, search uses the official YouTube Data API v3
 *   (search.list + videos.list) instead, and falls back to InnerTube whenever
 *   the key is missing, over quota, or rejected. The Data API returns metadata
 *   only — it has no audio endpoint, by design.
 * - `mode=file` never extracts audio from YouTube. It only serves files that
 *   are actually present in the Traspotify library (`AUDIO_LIBRARY_BASE`, e.g.
 *   a Supabase Storage bucket of tracks we are allowed to distribute). When a
 *   track is not in the library the endpoint answers 404 + `not_in_library`
 *   and hands back the play link instead, so callers degrade gracefully.
 */

const INNERTUBE_BASE = 'https://music.youtube.com/youtubei/v1';
const CLIENT = {
  clientName: 'WEB_REMIX',
  clientVersion: '1.20250101.01.00',
};
const SITE = (process.env.TRASPOTIFY_BASE_URL || 'https://traspotify.vercel.app').replace(/\/+$/, '');
const MAX_LIMIT = 20;
const DEFAULT_LIMIT = 5;

const SONG_PARAMS = 'EgWKAQIIAWoKEAkQBRAKEAMQBA%3D%3D'; // songs filter
const TYPE_WORDS = new Set(['song', 'songs', 'video', 'videos', 'album', 'single', 'ep', 'playlist', 'artist']);

function setCors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

function json(res, status, body, cache = 'no-store') {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', cache);
  res.status(status).json(body);
}

/* ------------------------------------------------------------------ helpers */

function runs(node) {
  const list = node?.runs;
  return Array.isArray(list) ? list.map((r) => r?.text ?? '').join('') : '';
}

function walkFind(node, key, depth = 0) {
  if (!node || typeof node !== 'object' || depth > 12) return null;
  if (node[key]) return node[key];
  for (const k of Object.keys(node)) {
    const found = walkFind(node[k], key, depth + 1);
    if (found) return found;
  }
  return null;
}

function walkCollect(node, key, out = [], depth = 0) {
  if (!node || typeof node !== 'object' || depth > 14) return out;
  for (const k of Object.keys(node)) {
    if (k === key && node[k]) out.push(node[k]);
    walkCollect(node[k], key, out, depth + 1);
  }
  return out;
}

function bestThumb(thumbnails) {
  if (!Array.isArray(thumbnails) || thumbnails.length === 0) return null;
  const sorted = [...thumbnails].sort((a, b) => (b?.width ?? 0) - (a?.width ?? 0));
  const url = sorted[0]?.url;
  if (!url) return null;
  // Ask YouTube's CDN for a bigger square render than the search shelf ships.
  return url.replace(/=w\d+-h\d+/, '=w544-h544').replace(/=s\d+/, '=s544');
}

function parseDuration(text) {
  if (!text) return 0;
  const parts = String(text).split(':').map((p) => Number.parseInt(p, 10) || 0);
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return 0;
}

function videoIdOf(item) {
  return (
    item?.playlistItemData?.videoId ||
    walkFind(item, 'watchEndpoint')?.videoId ||
    walkFind(item, 'videoId') ||
    null
  );
}

function trackLinks(id, title, artist) {
  const q = encodeURIComponent([title, artist].filter(Boolean).join(' ').trim());
  return {
    id,
    site: SITE,
    play: `${SITE}/search?q=${q}`,
    watch: `https://music.youtube.com/watch?v=${id}`,
    app: `${SITE}/download`,
    privacy: `${SITE}/privacy`,
    file: `${SITE}/api/song?id=${id}&mode=file`,
  };
}

/** One search-result row -> a track object (or null when it is not a track). */
function parseResponsiveItem(item) {
  const id = videoIdOf(item);
  if (!id) return null;

  const columns = item.flexColumns ?? [];
  const title = runs(columns[0]?.musicResponsiveListItemFlexColumnRenderer?.text).trim();
  if (!title) return null;

  const metaText = runs(columns[1]?.musicResponsiveListItemFlexColumnRenderer?.text).trim();
  const parts = metaText
    .split('•')
    .map((p) => p.trim())
    .filter(Boolean);

  let durationText = '';
  const rest = [];
  for (const part of parts) {
    if (/^\d{1,2}:\d{2}(:\d{2})?$/.test(part)) durationText = part;
    else if (rest.length === 0 && TYPE_WORDS.has(part.toLowerCase())) continue;
    else rest.push(part);
  }

  const thumbs = walkFind(item, 'musicThumbnailRenderer')?.thumbnail?.thumbnails;
  const artist = rest[0] ?? '';
  const album = rest[1] ?? '';

  return {
    id,
    title,
    artist,
    album,
    duration: parseDuration(durationText),
    durationText,
    thumbnail: bestThumb(thumbs),
    thumbnailSmall: bestThumb(thumbs)?.replace('w544-h544', 'w226-h226') ?? null,
    links: trackLinks(id, title, artist),
  };
}

/* ------------------------------------------------------------- InnerTube IO */

async function innerTube(endpoint, body) {
  const response = await fetch(`${INNERTUBE_BASE}/${endpoint}?prettyPrint=false`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-YouTube-Client-Name': '67',
      'X-YouTube-Client-Version': CLIENT.clientVersion,
      Origin: 'https://music.youtube.com',
      Referer: 'https://music.youtube.com/',
      'Accept-Language': 'km-KH,km;q=0.9,en;q=0.8',
      'User-Agent':
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    },
    body: JSON.stringify({
      context: {
        client: { ...CLIENT, hl: 'km', gl: 'KH', userAgent: 'Mozilla/5.0', platform: 'DESKTOP' },
      },
      ...body,
    }),
    signal: AbortSignal.timeout(9000),
  });

  if (!response.ok) throw new Error(`InnerTube ${endpoint} responded ${response.status}`);
  return response.json();
}

/* --------------------------------------------------- official YouTube Data API */

const DATA_API = 'https://www.googleapis.com/youtube/v3';

function isoDurationToSeconds(iso) {
  const match = /^P(?:\d+D)?T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(String(iso || ''));
  if (!match) return 0;
  const [, h, m, s] = match;
  return (Number(h) || 0) * 3600 + (Number(m) || 0) * 60 + (Number(s) || 0);
}

function formatDuration(seconds) {
  if (!seconds) return '';
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/**
 * Official search via YouTube Data API v3. Returns null when no key is
 * configured or the API refuses the request, so callers fall back to InnerTube.
 * Quota: search.list costs 100 units, videos.list 1 — 10k units/day by default.
 */
async function dataApiSearch(query, limit) {
  const key = (process.env.YOUTUBE_API_KEY || '').trim();
  if (!key) return null;

  const searchUrl = new URL(`${DATA_API}/search`);
  searchUrl.searchParams.set('part', 'snippet');
  searchUrl.searchParams.set('q', query);
  searchUrl.searchParams.set('type', 'video');
  searchUrl.searchParams.set('videoCategoryId', '10'); // Music
  searchUrl.searchParams.set('maxResults', String(Math.min(limit, 25)));
  searchUrl.searchParams.set('key', key);

  const searchResponse = await fetch(searchUrl, { signal: AbortSignal.timeout(9000) });
  if (!searchResponse.ok) {
    const detail = await searchResponse.text().catch(() => '');
    throw new Error(`YouTube Data API search ${searchResponse.status} ${detail.slice(0, 120)}`);
  }
  const searchData = await searchResponse.json();
  const ids = (searchData.items || []).map((item) => item.id?.videoId).filter(Boolean);
  if (!ids.length) return [];

  const videosUrl = new URL(`${DATA_API}/videos`);
  videosUrl.searchParams.set('part', 'contentDetails,snippet');
  videosUrl.searchParams.set('id', ids.join(','));
  videosUrl.searchParams.set('key', key);
  const videosResponse = await fetch(videosUrl, { signal: AbortSignal.timeout(9000) });
  const durations = new Map();
  if (videosResponse.ok) {
    const videosData = await videosResponse.json();
    for (const item of videosData.items || []) {
      durations.set(item.id, isoDurationToSeconds(item.contentDetails?.duration));
    }
  }

  return ids.slice(0, limit).map((id) => {
    const snippet =
      (searchData.items || []).find((item) => item.id?.videoId === id)?.snippet ?? {};
    const title = String(snippet.title || 'Unknown track').trim();
    const artist = String(snippet.channelTitle || '').replace(/\s*-\s*Topic$/i, '').trim();
    const seconds = durations.get(id) ?? 0;
    return {
      id,
      title,
      artist,
      album: '',
      duration: seconds,
      durationText: formatDuration(seconds),
      thumbnail: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
      thumbnailSmall: `https://i.ytimg.com/vi/${id}/mqdefault.jpg`,
      links: trackLinks(id, title, artist),
      source: 'youtube-data-api',
    };
  });
}

async function search(query, limit) {
  try {
    const viaApi = await dataApiSearch(query, limit);
    if (viaApi && viaApi.length) return viaApi;
  } catch (error) {
    // No key, quota exhausted, or key rejected: InnerTube keeps search working.
    console.warn('[song] Data API unavailable, using InnerTube:', String(error?.message || error));
  }

  const data = await innerTube('search', { query, params: SONG_PARAMS });
  const items = walkCollect(data, 'musicResponsiveListItemRenderer');
  const tracks = [];
  const seen = new Set();
  for (const item of items) {
    const track = parseResponsiveItem(item);
    if (!track || seen.has(track.id)) continue;
    seen.add(track.id);
    track.source = 'innertube';
    tracks.push(track);
    if (tracks.length >= limit) break;
  }
  return tracks;
}

/** Metadata for a single videoId, from the watch-next panel (no /player call). */
async function lookup(id) {
  const data = await innerTube('next', { videoId: id });
  const panel = walkFind(data, 'playlistPanelRenderer');
  const entries = (panel?.contents ?? [])
    .map((c) => c.playlistPanelVideoRenderer)
    .filter(Boolean);
  const match = entries.find((e) => e.videoId === id) ?? entries[0];

  if (match) {
    const title = runs(match.title).trim();
    const byline = runs(match.longBylineText || match.shortBylineText).trim();
    const parts = byline.split('•').map((p) => p.trim()).filter(Boolean);
    const durationText = runs(match.lengthText).trim();
    return {
      id,
      title: title || 'Unknown track',
      artist: parts[0] ?? '',
      album: parts[1] ?? '',
      duration: parseDuration(durationText),
      durationText,
      thumbnail: bestThumb(match.thumbnail?.thumbnails),
      thumbnailSmall: bestThumb(match.thumbnail?.thumbnails)?.replace('w544-h544', 'w226-h226') ?? null,
      links: trackLinks(id, title, parts[0] ?? ''),
    };
  }

  // Fallback: YouTube's public oEmbed endpoint (title + channel only).
  try {
    const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(
      `https://www.youtube.com/watch?v=${id}`,
    )}&format=json`;
    const response = await fetch(oembedUrl, { signal: AbortSignal.timeout(6000) });
    if (response.ok) {
      const data = await response.json();
      const title = String(data.title || 'Unknown track').trim();
      const artist = String(data.author_name || '').replace(/\s*-\s*Topic$/i, '');
      return {
        id,
        title,
        artist,
        album: '',
        duration: 0,
        durationText: '',
        thumbnail: data.thumbnail_url ?? null,
        thumbnailSmall: data.thumbnail_url ?? null,
        links: trackLinks(id, title, artist),
      };
    }
  } catch {
    /* fall through */
  }
  return { id, title: 'Unknown track', artist: '', album: '', duration: 0, durationText: '', thumbnail: null, thumbnailSmall: null, links: trackLinks(id, '') };
}

/* ------------------------------------------------------------- file library */

/**
 * The licensed audio library, if one is configured. Files are addressed by
 * video id: <AUDIO_LIBRARY_BASE>/<id>.mp3 (a public Supabase Storage bucket,
 * a CDN folder, an S3 bucket...). Nothing else is ever served as audio.
 */
async function libraryFile(id) {
  const base = (process.env.AUDIO_LIBRARY_BASE || '').replace(/\/+$/, '');
  if (!base) return null;
  const candidates = [`${base}/${id}.mp3`, `${base}/${id}.m4a`, `${base}/${id}.ogg`];
  for (const url of candidates) {
    try {
      const head = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(6000) });
      if (head.ok) {
        return { url, size: Number(head.headers.get('content-length') || 0), type: head.headers.get('content-type') };
      }
    } catch {
      /* try next */
    }
  }
  return null;
}

/* ---------------------------------------------------------------- handler */

export default async function handler(req, res) {
  setCors(res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return json(res, 405, { ok: false, error: 'method_not_allowed', allow: 'GET' });
  }

  const id = typeof req.query?.id === 'string' ? req.query.id.trim() : '';
  const q = typeof req.query?.q === 'string' ? req.query.q.trim() : '';
  const mode = typeof req.query?.mode === 'string' ? req.query.mode.trim() : 'link';
  const limit = Math.min(Math.max(Number.parseInt(req.query?.limit, 10) || DEFAULT_LIMIT, 1), MAX_LIMIT);

  if (id && !/^[A-Za-z0-9_-]{6,20}$/.test(id)) {
    return json(res, 400, { ok: false, error: 'invalid_id' });
  }

  try {
    /* ---- audio file (licensed library only) ---- */
    if (id && mode === 'file') {
      const file = await libraryFile(id);
      if (!file) {
        const track = await lookup(id).catch(() => null);
        return json(res, 404, {
          ok: false,
          error: 'not_in_library',
          message: 'This track is streamed in Traspotify; it has no downloadable file in the Traspotify library.',
          track,
          play: track?.links?.play ?? `${SITE}/search?q=${encodeURIComponent(id)}`,
        });
      }
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.setHeader('Content-Type', file.type || 'audio/mpeg');
      res.status(302).setHeader('Location', file.url);
      return res.end();
    }

    /* ---- single track ---- */
    if (id) {
      const track = await lookup(id);
      return json(res, 200, { ok: true, track, api: 'traspotify.song.v1' }, 'public, s-maxage=600, stale-while-revalidate=3600');
    }

    /* ---- search ---- */
    if (q) {
      const tracks = await search(q, limit);
      return json(
        res,
        200,
        {
          ok: true,
          query: q,
          count: tracks.length,
          source: tracks[0]?.source ?? 'innertube',
          tracks,
          api: 'traspotify.song.v1',
        },
        'public, s-maxage=300, stale-while-revalidate=3600',
      );
    }

    /* ---- self-documenting root ---- */
    return json(res, 200, {
      ok: true,
      api: 'traspotify.song.v1',
      site: SITE,
      endpoints: {
        search: `${SITE}/api/song?q=<text>&limit=5`,
        track: `${SITE}/api/song?id=<videoId>`,
        file: `${SITE}/api/song?id=<videoId>&mode=file`,
      },
      notes: [
        'mode=file serves audio only for tracks that exist in the licensed Traspotify library.',
        'Every other track is played inside Traspotify (links.play).',
      ],
    });
  } catch (error) {
    return json(res, 502, { ok: false, error: 'upstream_failed', message: String(error?.message || error) });
  }
}
