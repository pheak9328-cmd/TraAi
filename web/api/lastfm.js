import crypto from 'node:crypto';

/**
 * `POST /api/lastfm` — signs a Last.fm API call so the app does not have to.
 *
 * Last.fm's scheme is `api_sig = MD5(sorted(k + v) + secret)`, and the secret is
 * not supposed to be anywhere an APK can be unzipped. Shipping it in
 * `BuildConfig` meant anyone could scrobble as this application, and the only way
 * to fix that is to move the signature to somewhere the secret already lives —
 * this deployment, next to the OAuth one.
 *
 * What this deliberately is **not**:
 *
 * - not an open proxy: the upstream is a constant, and the client never chooses
 *   a URL;
 * - not a signing oracle: only the two scrobbling methods plus `auth.getSession`
 *   are allowed, so the endpoint cannot be used to mint signatures for arbitrary
 *   Last.fm calls;
 * - not a place passwords arrive: `auth.getMobileSession` is refused, so the
 *   app's username/password sign-in keeps talking straight to Last.fm with a
 *   secret the user entered themselves;
 * - not somewhere the session key is logged. It passes through (the signature
 *   covers `sk`), which is why this is opt-in: the relay operator can see a
 *   user's scrobbling credential, and the app says so where the feature is
 *   turned on.
 *
 * The response is Last.fm's own JSON, unmodified, so the client parses exactly
 * what it parsed before.
 */

export const LASTFM_ENDPOINT = 'https://ws.audioscrobbler.com/2.0/';

/** The calls the app makes once it is signed in, plus the browser token exchange. */
export const ALLOWED_METHODS = new Set([
  'track.scrobble',
  'track.updateNowPlaying',
  'auth.getSession',
  'user.getInfo',
]);

/** Parameters that are never part of the signature. */
const UNSIGNED = new Set(['api_sig', 'format', 'callback']);

export function md5Hex(value) {
  return crypto.createHash('md5').update(value, 'utf8').digest('hex');
}

/**
 * `api_sig` for a set of parameters: keys sorted, `key + value` concatenated in
 * that order, then the secret appended. `format` and `api_sig` itself are
 * excluded — Last.fm excludes them, and a signature that includes them is
 * rejected upstream.
 */
export function signParams(params, secret) {
  const keys = Object.keys(params)
    .filter((key) => !UNSIGNED.has(key))
    .sort();
  const joined = keys.map((key) => key + params[key]).join('');
  return md5Hex(joined + secret);
}

/** A form body, whether Vercel handed us a parsed object, a string or a Buffer. */
export function readFormBody(req) {
  const body = req?.body;
  if (body && typeof body === 'object' && !Buffer.isBuffer(body)) {
    const out = {};
    for (const [key, value] of Object.entries(body)) {
      if (value == null) continue;
      if (Array.isArray(value)) continue;
      out[key] = String(value);
    }
    return out;
  }
  const text = Buffer.isBuffer(body) ? body.toString('utf8') : body;
  if (typeof text !== 'string' || !text) return null;
  // A JSON body is accepted too: the app sends a form, a curl example may not.
  if (text.trimStart().startsWith('{')) {
    try {
      const parsed = JSON.parse(text);
      return parsed && typeof parsed === 'object' ? readFormBody({ body: parsed }) : null;
    } catch {
      return null;
    }
  }
  const out = {};
  for (const [key, value] of new URLSearchParams(text)) out[key] = value;
  return out;
}

export function readLastfmConfig(env = process.env) {
  return {
    apiKey: (env.LASTFM_API_KEY || '').trim(),
    secret: (env.LASTFM_SECRET || '').trim(),
  };
}

export function lastfmConfigured(config) {
  return Boolean(config.apiKey && config.secret);
}

function sendJson(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.end(JSON.stringify(body));
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');

  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'method_not_allowed' });
  }

  const config = readLastfmConfig();
  if (!lastfmConfigured(config)) {
    const missing = [];
    if (!config.apiKey) missing.push('LASTFM_API_KEY');
    if (!config.secret) missing.push('LASTFM_SECRET');
    return sendJson(res, 503, { error: 'not_configured', missing });
  }

  const params = readFormBody(req);
  if (!params) return sendJson(res, 400, { error: 'invalid_request' });

  const method = params.method;
  if (typeof method !== 'string' || !ALLOWED_METHODS.has(method)) {
    return sendJson(res, 400, { error: 'method_not_allowed' });
  }

  // The key is public by nature, but the endpoint always uses this deployment's
  // own, so a client cannot aim it at somebody else's application.
  const signed = { ...params, api_key: config.apiKey };
  delete signed.api_sig;
  delete signed.format;
  delete signed.callback;
  signed.api_sig = signParams(signed, config.secret);
  signed.format = 'json';

  let upstream;
  try {
    upstream = await fetch(LASTFM_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': 'Traspotify (https://traspotify.vercel.app)',
      },
      body: new URLSearchParams(signed).toString(),
    });
  } catch {
    return sendJson(res, 502, { error: 'upstream_unreachable' });
  }

  const text = await upstream.text();
  res.statusCode = upstream.ok ? 200 : 502;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.end(text);
}
