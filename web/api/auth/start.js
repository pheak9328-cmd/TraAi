import {
  buildGoogleAuthorizeUrl,
  callbackUri,
  isAllowedAppRedirect,
  isConfigured,
  isOpaque,
  notConfiguredPage,
  pkceChallenge,
  pkceVerifier,
  readConfig,
  seal,
  sendHtml,
  sendJson,
  stateCookie,
  STATE_TTL_SECONDS,
} from '../_oauth.js';

/**
 * GET /api/auth/start?provider=google&state=…&claim_challenge=…&app_redirect=…
 *
 * The first half of the relayed flow. It validates what the app sent, generates
 * this server's own PKCE verifier, and sends the browser to Google's consent
 * screen.
 *
 * The verifier never leaves the server in a readable form: it goes into an
 * AES-GCM sealed cookie scoped to /api/auth, which is what makes this
 * stateless — a Vercel function has no session store to put it in — without
 * putting it in the URL where the browser's history would keep it.
 */
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');

  if (req.method !== 'GET') {
    return sendJson(res, 405, { ok: false, error: 'method_not_allowed' });
  }

  const url = new URL(req.url || '/', `https://${req.headers?.host || 'traspotify.vercel.app'}`);
  const provider = url.searchParams.get('provider');
  const state = url.searchParams.get('state');
  const claimChallenge = url.searchParams.get('claim_challenge');
  const appRedirect = url.searchParams.get('app_redirect');

  if (provider !== 'google') {
    return sendHtml(res, 400, badRequestPage(
      'Unsupported provider',
      'This endpoint only relays Google. Spotify signs in directly from the app with PKCE.',
    ));
  }
  // `state` and the claim challenge are the app's own 32 random bytes; anything
  // outside base64url or off-length is not something this app generated.
  if (!isOpaque(state) || !isOpaque(claimChallenge)) {
    return sendHtml(res, 400, badRequestPage(
      'Sign-in could not be started',
      'The app sent an authorization request this server could not validate. Update the app and try again.',
    ));
  }
  if (!isAllowedAppRedirect(appRedirect)) {
    return sendHtml(res, 400, badRequestPage(
      'Sign-in could not be started',
      'The return link was not a Traspotify link, so nothing was redirected to it.',
    ));
  }

  const config = readConfig();
  if (!isConfigured(config)) {
    const missing = [];
    if (!config.clientId) missing.push('GOOGLE_OAUTH_CLIENT_ID');
    if (!config.clientSecret) missing.push('GOOGLE_OAUTH_CLIENT_SECRET');
    if (!config.key) missing.push('AUTH_RELAY_SECRET');
    return sendHtml(res, 503, notConfiguredPage(missing));
  }

  const verifier = pkceVerifier();
  const sealed = seal(config.key, {
    v: 1,
    kind: 'google-start',
    provider: 'google',
    state,
    verifier,
    claimChallenge,
    appRedirect,
    exp: Math.floor(Date.now() / 1000) + STATE_TTL_SECONDS,
  });

  res.setHeader('Set-Cookie', stateCookie(sealed));
  res.statusCode = 302;
  res.setHeader('Location', buildGoogleAuthorizeUrl({
    clientId: config.clientId,
    redirectUri: callbackUri(config),
    state,
    codeChallenge: pkceChallenge(verifier),
  }));
  res.end();
}

function badRequestPage(title, message) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${title}</title></head>
<body style="font:16px/1.5 system-ui; max-width:32rem; margin:4rem auto; padding:0 1rem">
<h1>${title}</h1><p>${message}</p>
</body></html>`;
}
