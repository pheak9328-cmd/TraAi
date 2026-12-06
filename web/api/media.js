/**
 * Direct-media fetch for the /convert tool.
 * ---------------------------------------------------------------------------
 * The converter runs entirely in the browser, so a pasted link normally hits
 * CORS. This endpoint fetches *direct media files* (a plain .mp4 / .m4a / .webm
 * URL on a CDN, a web server, a storage bucket…) and streams them back so the
 * browser can convert them locally.
 *
 * It deliberately does NOT fetch pages from video/music platforms (YouTube,
 * TikTok, Instagram, …): those are not direct files, and pulling their streams
 * down is against their terms. Callers get `platform_not_supported` and are
 * told to download the file themselves first.
 *
 *   GET /api/media?url=https://cdn.example.com/clip.mp4
 */

const PLATFORMS = [
  'youtube.com',
  'youtu.be',
  'youtube-nocookie.com',
  'googlevideo.com',
  'ytimg.com',
  'tiktok.com',
  'instagram.com',
  'facebook.com',
  'fb.watch',
  'fbcdn.net',
  'x.com',
  'twitter.com',
  'vimeo.com',
  'dailymotion.com',
  'twitch.tv',
  'soundcloud.com',
  'spotify.com',
  'scdn.co',
  'bilibili.com',
  'douyin.com',
  'kuaishou.com',
];

const PRIVATE_HOST = /^(localhost|127\.|0\.|10\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[?::1\]?$|.*\.local$|.*\.internal$)/i;

const MAX_BYTES = 512 * 1024 * 1024;

function json(res, status, body) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.status(status).json(body);
}

function isPlatform(host) {
  const h = host.toLowerCase();
  return PLATFORMS.some((domain) => h === domain || h.endsWith(`.${domain}`));
}

export const config = {
  api: {
    responseLimit: false,
  },
};

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return json(res, 405, { ok: false, error: 'method_not_allowed' });
  }

  const raw = typeof req.query?.url === 'string' ? req.query.url.trim() : '';
  if (!raw) return json(res, 400, { ok: false, error: 'missing_url' });

  let target;
  try {
    target = new URL(raw);
  } catch {
    return json(res, 400, { ok: false, error: 'invalid_url' });
  }

  if (target.protocol !== 'https:' && target.protocol !== 'http:') {
    return json(res, 400, { ok: false, error: 'invalid_protocol' });
  }
  if (PRIVATE_HOST.test(target.hostname)) {
    return json(res, 403, { ok: false, error: 'private_host' });
  }
  if (isPlatform(target.hostname)) {
    return json(res, 403, {
      ok: false,
      error: 'platform_not_supported',
      message:
        'Links from YouTube, TikTok, Instagram, Facebook and other platforms are not direct files. Download the video first, then drop the file here.',
    });
  }

  try {
    const upstream = await fetch(target, {
      method: req.method,
      redirect: 'follow',
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        Accept: 'video/*,audio/*,*/*;q=0.5',
      },
      signal: AbortSignal.timeout(60000),
    });

    if (!upstream.ok) {
      return json(res, 502, { ok: false, error: 'upstream_failed', status: upstream.status });
    }

    const type = (upstream.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!type.startsWith('video/') && !type.startsWith('audio/') && type !== 'application/octet-stream') {
      return json(res, 415, {
        ok: false,
        error: 'not_media',
        message: 'This link is not a direct video or audio file.',
        contentType: type || 'unknown',
      });
    }

    const length = Number(upstream.headers.get('content-length') || 0);
    if (length && length > MAX_BYTES) {
      return json(res, 413, { ok: false, error: 'too_large', bytes: length, maxBytes: MAX_BYTES });
    }

    res.setHeader('Content-Type', type.startsWith('video/') || type.startsWith('audio/') ? type : 'application/octet-stream');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    if (length) res.setHeader('Content-Length', String(length));
    res.status(200);

    if (req.method === 'HEAD' || !upstream.body) return res.end();

    const reader = upstream.body.getReader();
    let sent = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      sent += value.byteLength;
      if (sent > MAX_BYTES) {
        res.destroy();
        return;
      }
      res.write(Buffer.from(value));
    }
    return res.end();
  } catch (error) {
    if (!res.headersSent) {
      return json(res, 502, { ok: false, error: 'fetch_failed', message: String(error?.message || error) });
    }
    return res.end();
  }
}
