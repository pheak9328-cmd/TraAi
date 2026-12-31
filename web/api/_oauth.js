import crypto from 'node:crypto';

/**
 * The pieces of the OAuth relay that do not touch a request or a response.
 *
 * Why a relay exists at all: Google no longer lets an Android app use an
 * arbitrary custom URI scheme as a redirect (`traspotify://auth/google` is not
 * an accepted value, and the reverse-DNS scheme it does accept is off by
 * default for new clients), and a Web-application client — the only type whose
 * redirect may be an https URL on this domain — cannot exchange a code without
 * its client secret. So the secret stays here, on the server, and the app gets
 * a one-time code instead. No token and no secret ever appears in a URL.
 *
 * Everything in this module is pure except the two token calls, which take a
 * `fetch` override so they can be tested without a network.
 */

export const DEEP_LINK_PREFIX = 'traspotify://auth/';

/** The cookie that carries the server's PKCE verifier from /start to /callback. */
export const STATE_COOKIE = 'tp_oauth_pending';

/** How long the browser has to come back. Mirrors the app's own pending request. */
export const STATE_TTL_SECONDS = 600;

/**
 * How long the one-time code in the deep link stays redeemable.
 *
 * Short because the code sits in a URL that a log or a screenshot can capture:
 * the app redeems it within a second of the browser closing, so two minutes is
 * generous and anything longer only helps an attacker.
 */
export const CLAIM_TTL_SECONDS = 120;

export const GOOGLE_AUTHORIZE_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
export const GOOGLE_TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';

/**
 * Identity plus read access to the listener's own YouTube account. Playback
 * and the YT Music library still come from the app's in-app session — a Data
 * API token cannot replace that, and this list does not pretend it can.
 */
export const GOOGLE_SCOPES = [
  'openid',
  'email',
  'profile',
  'https://www.googleapis.com/auth/youtube.readonly',
];

export const SPOTIFY_AUTHORIZE_ENDPOINT = 'https://accounts.spotify.com/authorize';
export const SPOTIFY_TOKEN_ENDPOINT = 'https://accounts.spotify.com/api/token';
export const SPOTIFY_ME_ENDPOINT = 'https://api.spotify.com/v1/me';

/**
 * Profile and library reads, and nothing that claims to be playback: Spotify's
 * public Web API exposes neither playback nor Canvas, so a token from here
 * cannot stand in for the in-app web session that provides them.
 */
export const SPOTIFY_SCOPES = [
  'user-read-email',
  'user-read-private',
  'playlist-read-private',
  'playlist-read-collaborative',
  'user-library-read',
];

/**
 * What differs between the two providers, in one table.
 *
 * `usesSecret` is the whole reason the relay exists for Google and is optional
 * for Spotify: Google's Web client type cannot exchange a code without its
 * client secret, while Spotify accepts an authorization-code exchange from a
 * public client that proves itself with PKCE. The relay keeps the same shape for
 * both, so the app has one return leg either way.
 */
export const PROVIDERS = {
  google: {
    id: 'google',
    authorize: GOOGLE_AUTHORIZE_ENDPOINT,
    token: GOOGLE_TOKEN_ENDPOINT,
    scopes: GOOGLE_SCOPES,
    usesSecret: true,
  },
  spotify: {
    id: 'spotify',
    authorize: SPOTIFY_AUTHORIZE_ENDPOINT,
    token: SPOTIFY_TOKEN_ENDPOINT,
    scopes: SPOTIFY_SCOPES,
    usesSecret: false,
  },
};

export const SUPPORTED_PROVIDERS = new Set(Object.keys(PROVIDERS));

// ---- encoding ----

export function base64url(value) {
  return Buffer.from(value).toString('base64url');
}

export function randomToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString('base64url');
}

export function sha256Base64url(value) {
  return crypto.createHash('sha256').update(String(value), 'utf8').digest('base64url');
}

/** PKCE S256: BASE64URL(SHA256(ASCII(verifier))). */
export function pkceChallenge(verifier) {
  return sha256Base64url(verifier);
}

/**
 * A PKCE verifier: 48 random bytes as base64url, which is 64 characters drawn
 * from `A-Za-z0-9-_` — a subset of the RFC 7636 unreserved set, and inside its
 * 43..128 length window.
 */
export function pkceVerifier() {
  return randomToken(48).slice(0, 64);
}

/** Constant-time-ish comparison that also refuses a missing side. */
export function secretMatches(expected, actual) {
  if (typeof expected !== 'string' || typeof actual !== 'string') return false;
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(actual, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * `true` for an unguessable opaque value: base64url characters, reasonable
 * length. Used for the app's `state` and its claim challenge, both of which
 * must never be empty or attacker-chosen nonsense of unlimited size.
 */
export function isOpaque(value, { min = 20, max = 256 } = {}) {
  return typeof value === 'string'
    && value.length >= min
    && value.length <= max
    && /^[A-Za-z0-9_-]+$/.test(value);
}

/** Only this app's own return links are ever redirected to. */
export function isAllowedAppRedirect(value) {
  return typeof value === 'string' && /^traspotify:\/\/auth\/[a-z]+$/.test(value);
}

export function buildDeepLink(appRedirect, params) {
  if (!isAllowedAppRedirect(appRedirect)) throw new Error('app_redirect is not a Traspotify auth link');
  const url = new URL(appRedirect);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, String(value));
  }
  return url.toString();
}

// ---- sealing ----

/**
 * Derives the AES key from whatever the deployment put in `AUTH_RELAY_SECRET`.
 *
 * Hashed rather than parsed as base64, so any long random string works and
 * there is no "is this hex or base64" branch to get wrong. The secret still has
 * to be high entropy — 32 random bytes, minimum — because this cannot add
 * entropy, only normalise length.
 */
export function deriveKey(secret) {
  if (typeof secret !== 'string' || secret.trim().length < 32) return null;
  return crypto.createHash('sha256').update(secret.trim(), 'utf8').digest();
}

/**
 * AES-256-GCM: `iv | tag | ciphertext`, base64url.
 *
 * Authenticated encryption, not signing: the payload (a PKCE verifier, or a
 * token set) is secret, not merely tamper-evident, and GCM gives both from one
 * key and one primitive.
 */
export function seal(key, payload) {
  if (!Buffer.isBuffer(key) || key.length !== 32) throw new Error('seal needs a 32-byte key');
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = Buffer.from(JSON.stringify(payload), 'utf8');
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString('base64url');
}

/** Returns null for anything unreadable, tampered with, or past its `exp`. */
export function open(key, token) {
  if (!Buffer.isBuffer(key) || key.length !== 32) return null;
  try {
    const raw = Buffer.from(String(token), 'base64url');
    if (raw.length < 12 + 16 + 2) return null;
    const iv = raw.subarray(0, 12);
    const tag = raw.subarray(12, 28);
    const ciphertext = raw.subarray(28);
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    const payload = JSON.parse(plaintext.toString('utf8'));
    if (!payload || typeof payload !== 'object') return null;
    if (typeof payload.exp !== 'number' || payload.exp * 1000 <= Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

// ---- cookies ----

export function parseCookieHeader(header, name) {
  if (typeof header !== 'string' || !header) return null;
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index < 0) continue;
    if (part.slice(0, index).trim() !== name) continue;
    return decodeURIComponent(part.slice(index + 1).trim());
  }
  return null;
}

export function stateCookie(value, { maxAgeSeconds = STATE_TTL_SECONDS } = {}) {
  return [
    `${STATE_COOKIE}=${encodeURIComponent(value)}`,
    'Path=/api/auth',
    'HttpOnly',
    'Secure',
    'SameSite=Lax',
    `Max-Age=${maxAgeSeconds}`,
  ].join('; ');
}

export function clearedStateCookie() {
  return `${STATE_COOKIE}=; Path=/api/auth; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
}

// ---- Google ----

export function buildGoogleAuthorizeUrl({
  clientId,
  redirectUri,
  state,
  codeChallenge,
  scopes = GOOGLE_SCOPES,
}) {
  const url = new URL(GOOGLE_AUTHORIZE_ENDPOINT);
  url.searchParams.set('client_id', clientId);
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', scopes.join(' '));
  url.searchParams.set('state', state);
  url.searchParams.set('code_challenge', codeChallenge);
  url.searchParams.set('code_challenge_method', 'S256');
  // `offline` is what yields a refresh token at all; `consent` makes Google
  // hand out a fresh one on a second connect instead of only the first.
  url.searchParams.set('access_type', 'offline');
  url.searchParams.set('prompt', 'consent');
  url.searchParams.set('include_granted_scopes', 'true');
  return url.toString();
}

async function postForm(url, form, fetchImpl) {
  const response = await fetchImpl(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: new URLSearchParams(form).toString(),
  });
  const text = await response.text();
  let body = null;
  try {
    body = JSON.parse(text);
  } catch {
    body = null;
  }
  return { ok: response.ok, status: response.status, body, text };
}

export async function exchangeGoogleCode({
  clientId,
  clientSecret,
  code,
  codeVerifier,
  redirectUri,
  fetchImpl = fetch,
}) {
  return postForm(GOOGLE_TOKEN_ENDPOINT, {
    grant_type: 'authorization_code',
    code,
    code_verifier: codeVerifier,
    redirect_uri: redirectUri,
    client_id: clientId,
    client_secret: clientSecret,
  }, fetchImpl);
}

export async function refreshGoogleToken({
  clientId,
  clientSecret,
  refreshToken,
  fetchImpl = fetch,
}) {
  return postForm(GOOGLE_TOKEN_ENDPOINT, {
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
    client_id: clientId,
    client_secret: clientSecret,
  }, fetchImpl);
}

/**
 * The consent URL for either provider.
 *
 * Google gets its offline-access parameters; Spotify gets the same PKCE
 * parameters without them, because Spotify always returns a refresh token to a
 * `user-*` scope grant and has no `access_type` to ask with.
 */
export function buildAuthorizeUrl({
  provider,
  clientId,
  redirectUri,
  state,
  codeChallenge,
  scopes,
}) {
  const spec = PROVIDERS[provider];
  if (!spec) throw new Error(`unknown provider: ${provider}`);
  if (provider === 'google') {
    return buildGoogleAuthorizeUrl({ clientId, redirectUri, state, codeChallenge, scopes });
  }
  const url = new URL(spec.authorize);
  url.searchParams.set('client_id', clientId);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('scope', (scopes || spec.scopes).join(' '));
  url.searchParams.set('state', state);
  url.searchParams.set('code_challenge', codeChallenge);
  url.searchParams.set('code_challenge_method', 'S256');
  return url.toString();
}

/**
 * Redeems an authorization code. `clientSecret` is sent only to a provider that
 * requires one, so Spotify's exchange is the public-client shape: code, verifier,
 * client id, redirect — and nothing that has to be kept on a server.
 */
export async function exchangeCode({
  provider,
  clientId,
  clientSecret,
  code,
  codeVerifier,
  redirectUri,
  fetchImpl = fetch,
}) {
  const spec = PROVIDERS[provider];
  if (!spec) throw new Error(`unknown provider: ${provider}`);
  if (provider === 'google') {
    return exchangeGoogleCode({ clientId, clientSecret, code, codeVerifier, redirectUri, fetchImpl });
  }
  return postForm(spec.token, {
    grant_type: 'authorization_code',
    code,
    redirect_uri: redirectUri,
    client_id: clientId,
    code_verifier: codeVerifier,
  }, fetchImpl);
}

/** Renews an access token at the provider that issued it. */
export async function refreshAccessToken({
  provider,
  clientId,
  clientSecret,
  refreshToken,
  fetchImpl = fetch,
}) {
  const spec = PROVIDERS[provider];
  if (!spec) throw new Error(`unknown provider: ${provider}`);
  if (provider === 'google') {
    return refreshGoogleToken({ clientId, clientSecret, refreshToken, fetchImpl });
  }
  return postForm(spec.token, {
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
    client_id: clientId,
  }, fetchImpl);
}

/** A human label for the connected account, whichever provider it is. */
export async function fetchAccount({ provider, accessToken, fetchImpl = fetch }) {
  if (provider === 'google') return fetchGoogleEmail({ accessToken, fetchImpl });
  if (provider !== 'spotify') return null;
  try {
    const response = await fetchImpl(SPOTIFY_ME_ENDPOINT, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!response.ok) return null;
    const body = await response.json();
    for (const key of ['email', 'display_name', 'id']) {
      const value = body?.[key];
      if (typeof value === 'string' && value) return value;
    }
    return null;
  } catch {
    return null;
  }
}

/** Reads the account's own name for it, so the settings row can say who is connected. */
export async function fetchGoogleEmail({ accessToken, fetchImpl = fetch }) {
  try {
    const response = await fetchImpl('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!response.ok) return null;
    const body = await response.json();
    return typeof body?.email === 'string' && body.email ? body.email : null;
  } catch {
    return null;
  }
}

// ---- environment ----

/**
 * What this deployment has been configured with.
 *
 * Read per request rather than at module load: a Vercel function instance is
 * reused across invocations, and a cached "not configured" answer would outlive
 * the environment change that fixed it.
 */
export function readConfig(env = process.env) {
  return readProviderConfig('google', env);
}

/**
 * The same, for either provider. Spotify needs no client secret: its exchange is
 * the public-client PKCE shape, so only the client id and the relay's own key
 * are required for it to work.
 */
export function readProviderConfig(provider = 'google', env = process.env) {
  const spec = PROVIDERS[provider];
  if (!spec) throw new Error(`unknown provider: ${provider}`);
  const prefix = provider === 'google' ? 'GOOGLE_OAUTH' : 'SPOTIFY_OAUTH';
  return {
    provider,
    clientId: (env[`${prefix}_CLIENT_ID`] || '').trim(),
    clientSecret: (env[`${prefix}_CLIENT_SECRET`] || '').trim(),
    key: deriveKey(env.AUTH_RELAY_SECRET || ''),
    publicUrl: (env.AUTH_PUBLIC_URL || 'https://traspotify.vercel.app').trim().replace(/\/+$/, ''),
  };
}

/** `true` when this deployment can actually complete [config]'s flow. */
export function isConfigured(config) {
  const spec = PROVIDERS[config?.provider] || PROVIDERS.google;
  const needsSecret = spec.usesSecret;
  return Boolean(config?.clientId && config?.key && (!needsSecret || config?.clientSecret));
}

/** The environment variables a given provider is missing, for the 503 page. */
export function missingEnv(provider, config) {
  const spec = PROVIDERS[provider] || PROVIDERS.google;
  const prefix = provider === 'google' ? 'GOOGLE_OAUTH' : 'SPOTIFY_OAUTH';
  const missing = [];
  if (!config.clientId) missing.push(`${prefix}_CLIENT_ID`);
  if (spec.usesSecret && !config.clientSecret) missing.push(`${prefix}_CLIENT_SECRET`);
  if (!config.key) missing.push('AUTH_RELAY_SECRET');
  return missing;
}

export function callbackUri(config, provider = config?.provider || 'google') {
  return `${config.publicUrl}/api/auth/${provider}/callback`;
}

// ---- responses ----

/**
 * The page the browser lands on after a successful (or cancelled) sign-in.
 *
 * A page rather than a bare 302 to the custom scheme: Chrome on Android can
 * refuse a server-initiated navigation to a non-http scheme, and a link the
 * listener taps always works. The script tries the redirect first so the usual
 * case needs no tap at all.
 *
 * The link carries a one-time code and nothing else. The tokens are sealed with
 * AES-GCM inside it; a screenshot of this page is not a token.
 */
export function returnPageHtml({ deepLink, title, message }) {
  const target = JSON.stringify(deepLink);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>
  :root { color-scheme: dark; }
  body { margin: 0; min-height: 100vh; display: grid; place-items: center;
         background: #121212; color: #f4f4f4;
         font: 16px/1.5 -apple-system, "Segoe UI", Roboto, system-ui, sans-serif; }
  main { max-width: 26rem; padding: 2rem; text-align: center; }
  h1 { font-size: 1.25rem; font-weight: 600; margin: 0 0 .75rem; }
  p { margin: 0 0 1.5rem; color: #b9b9b9; }
  a { display: inline-block; padding: .75rem 1.5rem; border-radius: 999px;
      background: #f4f4f4; color: #121212; font-weight: 600; text-decoration: none; }
</style>
</head>
<body>
<main>
  <h1>${escapeHtml(title)}</h1>
  <p>${escapeHtml(message)}</p>
  <a href="${escapeHtml(deepLink)}">Open Traspotify</a>
</main>
<script>location.replace(${target});</script>
</body>
</html>`;
}

export function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function sendHtml(res, status, html) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('Referrer-Policy', 'no-referrer');
  // Inline style and one inline script are the whole page; nothing else loads.
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'",
  );
  res.end(html);
}

export function sendJson(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.end(JSON.stringify(body));
}

/** What a misconfigured deployment says, in words the operator can act on. */
export function notConfiguredPage(missing) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Sign-in not configured</title></head>
<body style="font:16px/1.5 system-ui; max-width:32rem; margin:4rem auto; padding:0 1rem">
<h1>Sign-in is not configured</h1>
<p>This deployment is missing ${escapeHtml(missing.join(', '))}. An administrator has to
set them in the hosting environment before Traspotify can sign in with a provider.</p>
</body></html>`;
}

/**
 * A JSON body from a Vercel Node function.
 *
 * Vercel hands an already-parsed object when the request declared
 * `application/json`, and a string or a Buffer in some runtimes and test
 * harnesses. All three are the same body, so all three are accepted.
 */
export function readJsonBody(req) {
  const body = req?.body;
  if (body && typeof body === 'object' && !Buffer.isBuffer(body)) return body;
  const text = Buffer.isBuffer(body) ? body.toString('utf8') : body;
  if (typeof text === 'string' && text) {
    try {
      const parsed = JSON.parse(text);
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * `/api/_oauth` itself is not an endpoint, only the shared module the endpoints
 * import. Vercel treats every file under `api/` as one, so this answers the
 * accidental request instead of failing with an unhandled exception.
 */
export default function handler(_req, res) {
  res.statusCode = 404;
  res.end();
}
