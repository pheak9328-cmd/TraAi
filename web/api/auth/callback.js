import {
  CLAIM_TTL_SECONDS,
  STATE_COOKIE,
  buildDeepLink,
  callbackUri,
  clearedStateCookie,
  exchangeGoogleCode,
  fetchGoogleEmail,
  isConfigured,
  notConfiguredPage,
  open,
  parseCookieHeader,
  readConfig,
  returnPageHtml,
  seal,
  secretMatches,
  sendHtml,
} from '../_oauth.js';

/**
 * GET /api/auth/google/callback?code=…&state=…
 *
 * Google's registered redirect URI. It exchanges the authorization code for
 * tokens — with the client secret, which is the reason this hop exists at all —
 * then seals those tokens into a one-time code and hands the app a deep link
 * carrying that code and nothing else.
 *
 * The cancellation path comes back through the same page with `error=…` in the
 * deep link, so closing the consent screen ends as "cancelled" in the app
 * rather than as a browser page with nowhere to go.
 */
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');

  if (req.method !== 'GET') {
    return sendHtml(res, 405, errorPage('Wrong method', 'This address only answers GET.'));
  }

  const url = new URL(req.url || '/', `https://${req.headers?.host || 'traspotify.vercel.app'}`);
  const returnedState = url.searchParams.get('state');
  const code = url.searchParams.get('code');
  const error = url.searchParams.get('error');
  const errorDescription = url.searchParams.get('error_description');

  const config = readConfig();
  if (!isConfigured(config)) {
    const missing = [];
    if (!config.clientId) missing.push('GOOGLE_OAUTH_CLIENT_ID');
    if (!config.clientSecret) missing.push('GOOGLE_OAUTH_CLIENT_SECRET');
    if (!config.key) missing.push('AUTH_RELAY_SECRET');
    return sendHtml(res, 503, notConfiguredPage(missing));
  }

  // The sealed cookie is the only place the request's own state, verifier, claim
  // challenge and return link are recorded. Without it there is nothing to
  // verify against, so nothing is handed to the app.
  const sealed = parseCookieHeader(req.headers?.cookie, STATE_COOKIE);
  const pending = sealed ? open(config.key, sealed) : null;
  res.setHeader('Set-Cookie', clearedStateCookie());

  if (!pending || pending.kind !== 'google-start' || !secretMatches(pending.state, returnedState)) {
    return sendHtml(res, 400, errorPage(
      'Sign-in could not be verified',
      'This browser did not keep the sign-in request this server started, or the reply did not belong to it. Start again from the app.',
    ));
  }

  if (error) {
    // Cancellations and refusals travel back to the app so it can say what
    // happened; nothing is exchanged and no token exists.
    const deepLink = buildDeepLink(pending.appRedirect, {
      error,
      error_description: errorDescription,
      state: pending.state,
    });
    return sendHtml(res, 200, returnPageHtml({
      deepLink,
      title: error === 'access_denied' ? 'Sign-in cancelled' : 'Sign-in was refused',
      message: 'Returning to Traspotify.',
    }));
  }

  if (!code) {
    return sendHtml(res, 400, errorPage(
      'Sign-in could not be completed',
      'Google did not return an authorization code.',
    ));
  }

  const exchange = await exchangeGoogleCode({
    clientId: config.clientId,
    clientSecret: config.clientSecret,
    code,
    codeVerifier: pending.verifier,
    redirectUri: callbackUri(config),
  });

  if (!exchange.ok || !exchange.body?.access_token) {
    return sendHtml(res, 400, errorPage(
      'Sign-in could not be completed',
      `Google refused the code exchange (${exchange.body?.error || exchange.status}). Start again from the app.`,
    ));
  }

  const accessToken = exchange.body.access_token;
  const account = await fetchGoogleEmail({ accessToken });
  const expiresIn = Number(exchange.body.expires_in) || 3600;

  // The tokens are sealed, not serialised into the URL: what travels through
  // the browser is an opaque blob that only this server's key can open, and only
  // with the claim secret the app kept.
  const oneTimeCode = seal(config.key, {
    v: 1,
    kind: 'google-claim',
    provider: 'google',
    state: pending.state,
    claimChallenge: pending.claimChallenge,
    tokens: {
      access_token: accessToken,
      refresh_token: exchange.body.refresh_token || '',
      scope: exchange.body.scope || '',
      token_type: exchange.body.token_type || 'Bearer',
      expires_at: Date.now() + expiresIn * 1000,
    },
    account,
    exp: Math.floor(Date.now() / 1000) + CLAIM_TTL_SECONDS,
  });

  return sendHtml(res, 200, returnPageHtml({
    deepLink: buildDeepLink(pending.appRedirect, { code: oneTimeCode, state: pending.state }),
    title: 'Connected',
    message: 'Returning to Traspotify.',
  }));
}

function errorPage(title, message) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title></head>
<body style="font:16px/1.5 system-ui; color-scheme: dark; background:#121212; color:#f4f4f4;
             max-width:32rem; margin:4rem auto; padding:0 1.5rem">
<h1 style="font-size:1.25rem">${title}</h1><p style="color:#b9b9b9">${message}</p>
</body></html>`;
}
