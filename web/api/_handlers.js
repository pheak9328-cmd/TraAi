import {
  CLAIM_TTL_SECONDS,
  PROVIDERS,
  STATE_COOKIE,
  STATE_TTL_SECONDS,
  SUPPORTED_PROVIDERS,
  buildAuthorizeUrl,
  buildDeepLink,
  callbackUri,
  clearedStateCookie,
  exchangeCode,
  fetchAccount,
  isAllowedAppRedirect,
  isConfigured,
  isOpaque,
  missingEnv,
  notConfiguredPage,
  open,
  parseCookieHeader,
  pkceChallenge,
  pkceVerifier,
  readProviderConfig,
  returnPageHtml,
  seal,
  secretMatches,
  sendHtml,
  sendJson,
  stateCookie,
} from './_oauth.js';

/**
 * The two halves of the relayed flow, shared by the endpoints that serve them.
 *
 * One implementation for both providers because the differences are data, not
 * logic: where the consent screen is, whether the code exchange needs a secret,
 * and what the account is called. Everything a security review cares about —
 * the sealed cookie, the state check, the tokens sealed into a one-time code,
 * the absence of any token from a URL — is written once, here.
 */

const DISPLAY_NAME = { google: 'Google', spotify: 'Spotify' };

function label(provider) {
  return DISPLAY_NAME[provider] || 'the provider';
}

function badRequestPage(title, message) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title></head>
<body style="font:16px/1.5 system-ui; max-width:32rem; margin:4rem auto; padding:0 1rem">
<h1>${title}</h1><p>${message}</p>
</body></html>`;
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

/**
 * `GET /api/auth/start?provider=…&state=…&claim_challenge=…&app_redirect=…`
 *
 * Validates what the app sent, generates this server's own PKCE verifier, and
 * sends the browser to the provider's consent screen. The verifier never leaves
 * the server in a readable form: it goes into an AES-GCM sealed cookie scoped to
 * /api/auth, which is what makes this stateless — a Vercel function has no
 * session store to put it in — without putting it in the URL, where the
 * browser's history would keep it.
 *
 * An endpoint that names its own provider (used by nothing at the moment) can be
 * created with `startHandler('spotify')`; the generic one reads `?provider=`.
 */
export function startHandler(fixedProvider) {
  return async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store, max-age=0');

    if (req.method !== 'GET') {
      return sendJson(res, 405, { ok: false, error: 'method_not_allowed' });
    }

    const url = new URL(req.url || '/', `https://${req.headers?.host || 'traspotify.vercel.app'}`);
    const provider = fixedProvider || url.searchParams.get('provider');
    const state = url.searchParams.get('state');
    const claimChallenge = url.searchParams.get('claim_challenge');
    const appRedirect = url.searchParams.get('app_redirect');

    if (!provider || !SUPPORTED_PROVIDERS.has(provider)) {
      return sendHtml(res, 400, badRequestPage(
        'Unsupported provider',
        'This endpoint relays Google and Spotify. Sign in from the app so it sends a provider it supports.',
      ));
    }
    // `state` and the claim challenge are the app's own 32 random bytes;
    // anything outside base64url or off-length is not something this app made.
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

    const config = readProviderConfig(provider);
    if (!isConfigured(config)) {
      return sendHtml(res, 503, notConfiguredPage(missingEnv(provider, config)));
    }

    const verifier = pkceVerifier();
    const sealed = seal(config.key, {
      v: 1,
      kind: `${provider}-start`,
      provider,
      state,
      verifier,
      claimChallenge,
      appRedirect,
      exp: Math.floor(Date.now() / 1000) + STATE_TTL_SECONDS,
    });

    res.setHeader('Set-Cookie', stateCookie(sealed));
    res.statusCode = 302;
    res.setHeader('Location', buildAuthorizeUrl({
      provider,
      clientId: config.clientId,
      redirectUri: callbackUri(config, provider),
      state,
      codeChallenge: pkceChallenge(verifier),
      scopes: PROVIDERS[provider].scopes,
    }));
    res.end();
  };
}

/**
 * `GET /api/auth/{provider}/callback?code=…&state=…`
 *
 * The provider's registered redirect URI. Exchanges the authorization code for
 * tokens — with the client secret where the provider requires one, which is the
 * reason this hop exists at all — then seals those tokens into a one-time code
 * and hands the app a deep link carrying that code and nothing else.
 *
 * The cancellation path comes back through the same page with `error=…` in the
 * deep link, so closing the consent screen ends as "cancelled" in the app rather
 * than as a browser page with nowhere to go.
 */
export function callbackHandler(provider) {
  return async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store, max-age=0');

    if (!SUPPORTED_PROVIDERS.has(provider)) {
      return sendHtml(res, 404, errorPage('Unknown provider', 'This callback belongs to no provider.'));
    }
    if (req.method !== 'GET') {
      return sendHtml(res, 405, errorPage('Wrong method', 'This address only answers GET.'));
    }

    const url = new URL(req.url || '/', `https://${req.headers?.host || 'traspotify.vercel.app'}`);
    const returnedState = url.searchParams.get('state');
    const code = url.searchParams.get('code');
    const error = url.searchParams.get('error');
    const errorDescription = url.searchParams.get('error_description');

    const config = readProviderConfig(provider);
    if (!isConfigured(config)) {
      return sendHtml(res, 503, notConfiguredPage(missingEnv(provider, config)));
    }

    // The sealed cookie is the only place the request's own state, verifier,
    // claim challenge and return link are recorded. Without it there is nothing
    // to verify against, so nothing is handed to the app.
    const sealed = parseCookieHeader(req.headers?.cookie, STATE_COOKIE);
    const pending = sealed ? open(config.key, sealed) : null;
    res.setHeader('Set-Cookie', clearedStateCookie());

    if (
      !pending
      || pending.kind !== `${provider}-start`
      || pending.provider !== provider
      || !secretMatches(pending.state, returnedState)
    ) {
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
        `${label(provider)} did not return an authorization code.`,
      ));
    }

    const exchange = await exchangeCode({
      provider,
      clientId: config.clientId,
      clientSecret: config.clientSecret,
      code,
      codeVerifier: pending.verifier,
      redirectUri: callbackUri(config, provider),
    });

    if (!exchange.ok || !exchange.body?.access_token) {
      return sendHtml(res, 400, errorPage(
        'Sign-in could not be completed',
        `${label(provider)} refused the code exchange (${exchange.body?.error || exchange.status}). Start again from the app.`,
      ));
    }

    const accessToken = exchange.body.access_token;
    const account = await fetchAccount({ provider, accessToken });
    const expiresIn = Number(exchange.body.expires_in) || 3600;

    // The tokens are sealed, not serialised into the URL: what travels through
    // the browser is an opaque blob that only this server's key can open, and only
    // with the claim secret the app kept.
    const oneTimeCode = seal(config.key, {
      v: 1,
      kind: `${provider}-claim`,
      provider,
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
  };
}

/**
 * `/api/_handlers` is a module, not an endpoint. Vercel treats every file under
 * `api/` as one, so this answers the accidental request instead of failing.
 */
export default function handler(_req, res) {
  res.statusCode = 404;
  res.end();
}
