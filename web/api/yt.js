// Secure YouTube Music / InnerTube / Media Range proxy for Traspotify Web Player.
// Enables full browsing, searching, and audio playback in any browser (mobile & desktop)
// without requiring the Chrome browser extension.

export const config = {
  api: {
    bodyParser: false,
    responseLimit: false,
  },
};

const EXACT_HOSTS = new Set([
  'music.youtube.com',
  'www.youtube.com',
  'youtube.com',
  'jnn-pa.googleapis.com',
]);

function isAllowedHost(hostname) {
  const h = hostname.toLowerCase();
  if (EXACT_HOSTS.has(h)) return true;
  if (h.endsWith('.googlevideo.com') || h === 'googlevideo.com') return true;
  if (h.endsWith('.ytimg.com')) return true;
  return false;
}

const FORWARD_REQ_HEADERS = [
  'content-type',
  'range',
  'accept',
  'accept-language',
  'x-goog-api-key',
  'x-user-agent',
  'x-youtube-client-name',
  'x-youtube-client-version',
  'x-goog-visitor-id',
];

const FORWARD_RES_HEADERS = [
  'content-type',
  'content-range',
  'accept-ranges',
  'x-content-type-options',
];

async function readRawBody(req) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  return chunks.length ? Buffer.concat(chunks) : undefined;
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, HEAD, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Range, Accept, Accept-Language, X-Goog-Api-Key, X-User-Agent, X-YouTube-Client-Name, X-YouTube-Client-Version, X-Goog-Visitor-Id',
  );
  res.setHeader('Access-Control-Expose-Headers', 'Content-Length, Content-Range, Accept-Ranges, Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  const targetRaw = req.query?.url;
  if (!targetRaw || typeof targetRaw !== 'string') {
    return res.status(400).json({ error: 'Missing url parameter' });
  }

  let targetUrl;
  try {
    targetUrl = new URL(targetRaw);
  } catch {
    return res.status(400).json({ error: 'Invalid url parameter' });
  }

  if ((targetUrl.protocol !== 'https:' && targetUrl.protocol !== 'http:') || !isAllowedHost(targetUrl.hostname)) {
    return res.status(403).json({ error: 'Host not allowed' });
  }

  const upstreamHeaders = new Headers();
  for (const name of FORWARD_REQ_HEADERS) {
    const val = req.headers[name];
    if (typeof val === 'string' && val.length > 0) {
      upstreamHeaders.set(name, val);
    }
  }

  const isMusic = targetUrl.hostname === 'music.youtube.com';
  const origin = isMusic ? 'https://music.youtube.com' : 'https://www.youtube.com';
  upstreamHeaders.set('Origin', origin);
  upstreamHeaders.set('Referer', `${origin}/`);
  if (!upstreamHeaders.has('Accept-Language')) {
    upstreamHeaders.set('Accept-Language', 'km,en-US;q=0.9,en;q=0.8');
  }
  upstreamHeaders.set(
    'User-Agent',
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  );

  const method = (req.method || 'GET').toUpperCase();
  const body = method !== 'GET' && method !== 'HEAD' ? await readRawBody(req) : undefined;

  // InnerTube accepts JSON even when sent as text/plain; normalize to application/json if it looks like JSON.
  if (
    body &&
    targetUrl.pathname.startsWith('/youtubei/') &&
    (!upstreamHeaders.get('content-type') || upstreamHeaders.get('content-type').startsWith('text/plain'))
  ) {
    upstreamHeaders.set('Content-Type', 'application/json');
  }

  try {
    const upstream = await fetch(targetUrl.toString(), {
      method,
      headers: upstreamHeaders,
      body,
      redirect: 'follow',
      signal: AbortSignal.timeout(25000),
    });

    res.status(upstream.status);
    for (const name of FORWARD_RES_HEADERS) {
      const val = upstream.headers.get(name);
      if (val) res.setHeader(name, val);
    }

    // Cache static player scripts for 1 hour at the edge so startup is instant!
    if (method === 'GET' && targetUrl.pathname.startsWith('/s/player/')) {
      res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
    } else {
      res.setHeader('Cache-Control', 'no-store');
    }

    if (method === 'HEAD' || upstream.status === 204 || upstream.status === 304) {
      return res.end();
    }

    const buf = Buffer.from(await upstream.arrayBuffer());
    res.setHeader('Content-Length', String(buf.length));
    return res.send(buf);
  } catch (err) {
    return res.status(502).json({ error: 'Upstream YouTube request failed', detail: String(err) });
  }
}
