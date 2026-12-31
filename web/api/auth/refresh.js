import {
  isConfigured,
  readConfig,
  readJsonBody,
  refreshGoogleToken,
  sendJson,
} from '../_oauth.js';

/**
 * POST /api/auth/refresh  { provider, refresh_token }
 *
 * Renews a relayed Google access token.
 *
 * This hop is the price of keeping the client secret out of the APK: Google's
 * Web-application client will not refresh without it, so the app hands the
 * refresh token it stores (encrypted, Keystore-wrapped) back over TLS and gets
 * a new access token. A direct/PKCE client such as Spotify's refreshes on the
 * device and never comes here.
 *
 * The refresh token is not rotated by Google, so the app keeps the one it has.
 */
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');

  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'method_not_allowed' });
  }

  const config = readConfig();
  if (!isConfigured(config)) {
    return sendJson(res, 503, { error: 'not_configured' });
  }

  const body = readJsonBody(req);
  const provider = body?.provider;
  const refreshToken = body?.refresh_token;
  if (provider !== 'google' || typeof refreshToken !== 'string' || !refreshToken) {
    return sendJson(res, 400, { error: 'invalid_request' });
  }

  const renewed = await refreshGoogleToken({
    clientId: config.clientId,
    clientSecret: config.clientSecret,
    refreshToken,
  });

  if (!renewed.ok || !renewed.body?.access_token) {
    // `invalid_grant` means the listener removed the app's access at Google, or
    // the token was never valid: the app drops its copy on this answer.
    return sendJson(res, 400, {
      error: renewed.body?.error || 'refresh_failed',
      error_description: renewed.body?.error_description,
    });
  }

  return sendJson(res, 200, {
    provider: 'google',
    access_token: renewed.body.access_token,
    // Google does not rotate the refresh token; it is absent from the answer.
    refresh_token: renewed.body.refresh_token || undefined,
    token_type: renewed.body.token_type || 'Bearer',
    scope: renewed.body.scope || undefined,
    expires_in: Number(renewed.body.expires_in) || 3600,
  });
}

