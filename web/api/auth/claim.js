import {
  SUPPORTED_PROVIDERS,
  isConfigured,
  open,
  readJsonBody,
  readProviderConfig,
  secretMatches,
  sendJson,
  sha256Base64url,
} from '../_oauth.js';

/**
 * POST /api/auth/claim  { provider, code, claim }
 *
 * The app redeems the one-time code from the deep link here.
 *
 * Two factors, because the code travelled through a browser: the code itself
 * (sealed, short-lived) and the claim secret the app generated and never sent
 * anywhere — only its SHA-256 hash went to /start. A code recovered from a log
 * or a screenshot is useless without the secret on the device.
 *
 * Stateless, like everything else in this relay, so "one-time" is enforced by
 * the short expiry rather than by burning the code: 120 seconds is under the
 * time it takes to notice, copy and reuse it, and the tokens behind it stay
 * revocable at the provider either way.
 *
 * The provider is part of the request because the code is sealed for exactly one
 * of them: a code issued for Google is refused here when presented as Spotify.
 */
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');

  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'method_not_allowed' });
  }

  const body = readJsonBody(req);
  if (!body) return sendJson(res, 400, { error: 'invalid_request' });

  const { provider, code, claim } = body;
  if (typeof provider !== 'string' || !SUPPORTED_PROVIDERS.has(provider)) {
    return sendJson(res, 400, { error: 'unsupported_provider' });
  }
  if (typeof code !== 'string' || !code) return sendJson(res, 400, { error: 'invalid_request' });
  if (typeof claim !== 'string' || !claim) return sendJson(res, 400, { error: 'invalid_request' });

  const config = readProviderConfig(provider);
  if (!isConfigured(config)) {
    return sendJson(res, 503, { error: 'not_configured' });
  }

  const payload = open(config.key, code);
  if (!payload || payload.kind !== `${provider}-claim` || payload.provider !== provider) {
    // Expired, tampered with, or issued for something else — all the same
    // answer, because distinguishing them only helps whoever is trying.
    return sendJson(res, 410, { error: 'code_expired' });
  }
  if (!secretMatches(payload.claimChallenge, sha256Base64url(claim))) {
    return sendJson(res, 403, { error: 'claim_mismatch' });
  }

  const tokens = payload.tokens || {};
  if (!tokens.access_token) return sendJson(res, 410, { error: 'code_expired' });

  const expiresIn = Math.max(0, Math.floor((Number(tokens.expires_at || 0) - Date.now()) / 1000));
  return sendJson(res, 200, {
    provider,
    access_token: tokens.access_token,
    refresh_token: tokens.refresh_token || undefined,
    token_type: tokens.token_type || 'Bearer',
    scope: tokens.scope || undefined,
    expires_in: expiresIn,
    account: payload.account || undefined,
  });
}

