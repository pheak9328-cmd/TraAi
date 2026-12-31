import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  CLAIM_TTL_SECONDS,
  STATE_COOKIE,
  buildDeepLink,
  buildGoogleAuthorizeUrl,
  callbackUri,
  clearedStateCookie,
  deriveKey,
  isAllowedAppRedirect,
  isOpaque,
  open,
  parseCookieHeader,
  pkceChallenge,
  pkceVerifier,
  readConfig,
  seal,
  secretMatches,
} from '../../../api/_oauth.js';
import startHandler from '../../../api/auth/start.js';
import callbackHandler from '../../../api/auth/callback.js';
import claimHandler from '../../../api/auth/claim.js';
import refreshHandler from '../../../api/auth/refresh.js';

/**
 * The relay's own tests, because it is the half of the flow that holds a client
 * secret and therefore the half where a mistake is expensive: a token in a URL,
 * a state that is never checked, a claim secret that is not proved, or a
 * cancellation that dead-ends in the browser.
 */

const SECRET = 'test-relay-secret-with-more-than-32-characters';
const APP_REDIRECT = 'traspotify://auth/google';
const STATE = 'state-from-the-app-0123456789';
const CLAIM = 'claim-secret-from-the-app-0123456789';

function mockRes() {
  const res: any = { statusCode: 0, headers: {} as Record<string, string>, body: '' };
  res.setHeader = (name: string, value: string) => {
    res.headers[name.toLowerCase()] = value;
  };
  res.end = (body?: string) => {
    res.body = body ?? '';
  };
  return res;
}

function req(url: string, options: { method?: string; headers?: Record<string, string>; body?: unknown } = {}) {
  return {
    method: options.method ?? 'GET',
    url,
    headers: options.headers ?? {},
    body: options.body,
  } as any;
}

beforeEach(() => {
  process.env.GOOGLE_OAUTH_CLIENT_ID = 'google-client-id.apps.googleusercontent.com';
  process.env.GOOGLE_OAUTH_CLIENT_SECRET = 'google-client-secret';
  process.env.AUTH_RELAY_SECRET = SECRET;
  process.env.AUTH_PUBLIC_URL = 'https://traspotify.vercel.app';
});

afterEach(() => {
  delete process.env.GOOGLE_OAUTH_CLIENT_ID;
  delete process.env.GOOGLE_OAUTH_CLIENT_SECRET;
  delete process.env.AUTH_RELAY_SECRET;
  delete process.env.AUTH_PUBLIC_URL;
  vi.unstubAllGlobals();
});

async function startAndReadCookie(): Promise<string> {
  const res = mockRes();
  await startHandler(
    req(
      `/api/auth/start?provider=google&state=${STATE}`
        + `&claim_challenge=${pkceChallenge(CLAIM)}`
        + `&app_redirect=${encodeURIComponent(APP_REDIRECT)}`,
    ),
    res,
  );
  const header = res.headers['set-cookie'] as unknown as string;
  expect(header).toContain(`${STATE_COOKIE}=`);
  const value = header.split(`${STATE_COOKIE}=`)[1]?.split(';')[0] ?? '';
  return `${STATE_COOKIE}=${value}`;
}

describe('sealing', () => {
  it('round-trips a payload and refuses a tampered one', () => {
    const key = deriveKey(SECRET)!;
    const token = seal(key, { kind: 'google-claim', exp: Math.floor(Date.now() / 1000) + 60 });
    expect(open(key, token)?.kind).toBe('google-claim');

    const flipped = `${token.slice(0, -2)}${token.slice(-2) === 'AA' ? 'BB' : 'AA'}`;
    expect(open(key, flipped)).toBeNull();
    expect(open(deriveKey('another-secret-with-32-characters-or-more')!, token)).toBeNull();
    expect(open(key, 'not-a-token')).toBeNull();
  });

  it('treats an expired payload as absent', () => {
    const key = deriveKey(SECRET)!;
    const token = seal(key, { kind: 'google-claim', exp: Math.floor(Date.now() / 1000) - 1 });
    expect(open(key, token)).toBeNull();
  });

  it('refuses a secret short enough to guess', () => {
    expect(deriveKey('short')).toBeNull();
  });
});

describe('PKCE and validation', () => {
  it('computes the RFC 7636 challenge', () => {
    expect(pkceChallenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).toBe(
      'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
    );
  });

  it('generates verifiers the app would also accept', () => {
    const verifier = pkceVerifier();
    expect(verifier).toHaveLength(64);
    expect(verifier).toMatch(/^[A-Za-z0-9\-._~]{43,128}$/);
    expect(pkceVerifier()).not.toBe(verifier);
  });

  it('only redirects to this app', () => {
    expect(isAllowedAppRedirect(APP_REDIRECT)).toBe(true);
    expect(isAllowedAppRedirect('traspotify://auth/spotify')).toBe(true);
    expect(isAllowedAppRedirect('https://evil.example/cb')).toBe(false);
    expect(isAllowedAppRedirect('traspotify://party/AAAAAA')).toBe(false);
    expect(isAllowedAppRedirect('javascript:alert(1)')).toBe(false);
    expect(isAllowedAppRedirect('')).toBe(false);
    expect(isAllowedAppRedirect(undefined)).toBe(false);
  });

  it('rejects opaque values that are not opaque', () => {
    expect(isOpaque(STATE)).toBe(true);
    expect(isOpaque('short')).toBe(false);
    expect(isOpaque('has spaces in it and is long enough')).toBe(false);
    expect(isOpaque('x'.repeat(300))).toBe(false);
    expect(isOpaque(undefined)).toBe(false);
  });

  it('builds the deep link with only a code and a state', () => {
    const link = buildDeepLink(APP_REDIRECT, { code: 'abc', state: 'xyz' });
    expect(link).toBe('traspotify://auth/google?code=abc&state=xyz');
    expect(() => buildDeepLink('https://evil.example', { code: 'abc' })).toThrow();
  });
});

describe('GET /api/auth/start', () => {
  it('sends the browser to Google with PKCE and a sealed state cookie', async () => {
    const res = mockRes();
    await startHandler(
      req(
        `/api/auth/start?provider=google&state=${STATE}`
          + `&claim_challenge=${pkceChallenge(CLAIM)}`
          + `&app_redirect=${encodeURIComponent(APP_REDIRECT)}`,
      ),
      res,
    );

    expect(res.statusCode).toBe(302);
    const location = res.headers.location;
    const url = new URL(location);
    expect(url.origin + url.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    expect(url.searchParams.get('response_type')).toBe('code');
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('code_challenge')).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(url.searchParams.get('state')).toBe(STATE);
    expect(url.searchParams.get('access_type')).toBe('offline');
    expect(url.searchParams.get('redirect_uri')).toBe(
      'https://traspotify.vercel.app/api/auth/google/callback',
    );
    // Nothing secret is on the wire: the client secret stays on the server and
    // the PKCE verifier stays in the sealed cookie.
    expect(location).not.toContain('client_secret');
    expect(url.searchParams.get('code_verifier')).toBeNull();

    const cookie = res.headers['set-cookie'] as unknown as string;
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('Secure');
    expect(cookie).toContain('SameSite=Lax');
    expect(cookie).toContain('Path=/api/auth');
  });

  it('refuses a provider it does not relay', async () => {
    const res = mockRes();
    await startHandler(req('/api/auth/start?provider=spotify&state=' + STATE), res);
    expect(res.statusCode).toBe(400);
    expect(res.body).toContain('Unsupported provider');
  });

  it('refuses a return link that is not this app', async () => {
    const res = mockRes();
    await startHandler(
      req(
        `/api/auth/start?provider=google&state=${STATE}`
          + `&claim_challenge=${pkceChallenge(CLAIM)}`
          + `&app_redirect=${encodeURIComponent('https://evil.example/cb')}`,
      ),
      res,
    );
    expect(res.statusCode).toBe(400);
    expect(res.headers.location).toBeUndefined();
  });

  it('says which environment variables are missing instead of failing obscurely', async () => {
    delete process.env.GOOGLE_OAUTH_CLIENT_SECRET;
    const res = mockRes();
    await startHandler(
      req(
        `/api/auth/start?provider=google&state=${STATE}`
          + `&claim_challenge=${pkceChallenge(CLAIM)}`
          + `&app_redirect=${encodeURIComponent(APP_REDIRECT)}`,
      ),
      res,
    );
    expect(res.statusCode).toBe(503);
    expect(res.body).toContain('GOOGLE_OAUTH_CLIENT_SECRET');
  });
});

describe('GET /api/auth/google/callback', () => {
  const ACCESS = 'ya29.access-token-value';
  const REFRESH = '1//refresh-token-value';

  function googleStub() {
    return vi.fn(async (input: any, _init?: any) => {
      const url = String(input);
      if (url.includes('oauth2.googleapis.com/token')) {
        return new Response(
          JSON.stringify({
            access_token: ACCESS,
            refresh_token: REFRESH,
            expires_in: 3599,
            scope: 'openid email',
            token_type: 'Bearer',
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({ email: 'listener@example.com' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });
  }

  it('exchanges the code and hands the app a deep link that contains no token', async () => {
    const cookie = await startAndReadCookie();
    const fetchStub = googleStub();
    vi.stubGlobal('fetch', fetchStub);

    const res = mockRes();
    await callbackHandler(
      req(`/api/auth/google/callback?code=the-code&state=${STATE}`, { headers: { cookie } }),
      res,
    );

    expect(res.statusCode).toBe(200);
    expect(res.body).toContain('traspotify://auth/google?code=');
    expect(res.body).toContain(`state=${STATE}`);
    // The whole point of the relay: tokens are sealed inside the code, so
    // neither this page nor the URL it opens ever shows one.
    expect(res.body).not.toContain(ACCESS);
    expect(res.body).not.toContain(REFRESH);
    expect(res.headers['set-cookie']).toContain('Max-Age=0');

    const tokenCall = fetchStub.mock.calls.find(([url]) => String(url).includes('oauth2.googleapis.com/token'));
    const body = new URLSearchParams(String(tokenCall?.[1]?.body));
    expect(body.get('grant_type')).toBe('authorization_code');
    expect(body.get('code')).toBe('the-code');
    expect(body.get('client_secret')).toBe('google-client-secret');
    expect(body.get('code_verifier')).toBeTruthy();
  });

  it('refuses a state that is not the one the cookie belongs to', async () => {
    const cookie = await startAndReadCookie();
    const fetchStub = googleStub();
    vi.stubGlobal('fetch', fetchStub);

    const res = mockRes();
    await callbackHandler(
      req('/api/auth/google/callback?code=the-code&state=not-the-state', { headers: { cookie } }),
      res,
    );

    expect(res.statusCode).toBe(400);
    expect(res.body).not.toContain('traspotify://');
    expect(fetchStub).not.toHaveBeenCalled();
  });

  it('refuses a callback with no cookie at all', async () => {
    vi.stubGlobal('fetch', googleStub());
    const res = mockRes();
    await callbackHandler(req(`/api/auth/google/callback?code=the-code&state=${STATE}`), res);
    expect(res.statusCode).toBe(400);
  });

  it('sends a cancellation back to the app instead of dead-ending in the browser', async () => {
    const cookie = await startAndReadCookie();
    const fetchStub = googleStub();
    vi.stubGlobal('fetch', fetchStub);

    const res = mockRes();
    await callbackHandler(
      req(`/api/auth/google/callback?error=access_denied&state=${STATE}`, { headers: { cookie } }),
      res,
    );

    expect(res.statusCode).toBe(200);
    expect(res.body).toContain('error=access_denied');
    expect(res.body).toContain('Sign-in cancelled');
    expect(fetchStub).not.toHaveBeenCalled();
  });

  it('reports a refused exchange without inventing a token', async () => {
    const cookie = await startAndReadCookie();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 400 })),
    );

    const res = mockRes();
    await callbackHandler(
      req(`/api/auth/google/callback?code=the-code&state=${STATE}`, { headers: { cookie } }),
      res,
    );

    expect(res.statusCode).toBe(400);
    expect(res.body).toContain('invalid_grant');
    expect(res.body).not.toContain('traspotify://');
  });
});

describe('POST /api/auth/claim', () => {
  function sealedCode(): string {
    const key = deriveKey(SECRET)!;
    return seal(key, {
      v: 1,
      kind: 'google-claim',
      provider: 'google',
      state: STATE,
      claimChallenge: pkceChallenge(CLAIM),
      tokens: {
        access_token: 'ya29.access',
        refresh_token: '1//refresh',
        scope: 'openid email',
        token_type: 'Bearer',
        expires_at: Date.now() + 3_000_000,
      },
      account: 'listener@example.com',
      exp: Math.floor(Date.now() / 1000) + CLAIM_TTL_SECONDS,
    });
  }

  it('redeems the code with the claim secret the device kept', async () => {
    const res = mockRes();
    await claimHandler(
      req('/api/auth/claim', {
        method: 'POST',
        body: { provider: 'google', code: sealedCode(), claim: CLAIM },
      }),
      res,
    );

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body);
    expect(body.access_token).toBe('ya29.access');
    expect(body.refresh_token).toBe('1//refresh');
    expect(body.account).toBe('listener@example.com');
    expect(body.expires_in).toBeGreaterThan(0);
  });

  it('refuses a code presented without the matching claim secret', async () => {
    const res = mockRes();
    await claimHandler(
      req('/api/auth/claim', {
        method: 'POST',
        body: { provider: 'google', code: sealedCode(), claim: 'the-wrong-secret-entirely-0123456' },
      }),
      res,
    );
    expect(res.statusCode).toBe(403);
    expect(JSON.parse(res.body).error).toBe('claim_mismatch');
  });

  it('refuses an expired or tampered code', async () => {
    const expired = seal(deriveKey(SECRET)!, {
      v: 1,
      kind: 'google-claim',
      provider: 'google',
      claimChallenge: pkceChallenge(CLAIM),
      tokens: { access_token: 'x' },
      exp: Math.floor(Date.now() / 1000) - 10,
    });

    for (const code of [expired, 'garbage']) {
      const res = mockRes();
      await claimHandler(req('/api/auth/claim', { method: 'POST', body: { provider: 'google', code, claim: CLAIM } }), res);
      expect(res.statusCode).toBe(410);
    }
  });

  it('refuses a provider it did not issue the code for', async () => {
    const res = mockRes();
    await claimHandler(
      req('/api/auth/claim', { method: 'POST', body: { provider: 'spotify', code: sealedCode(), claim: CLAIM } }),
      res,
    );
    expect(res.statusCode).toBe(400);
  });
});

describe('POST /api/auth/refresh', () => {
  it('renews the access token server-side, where the secret is', async () => {
    const fetchStub = vi.fn(async (_input: any, _init?: any) =>
      new Response(JSON.stringify({ access_token: 'ya29.renewed', expires_in: 3599, scope: 'openid' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchStub);

    const res = mockRes();
    await refreshHandler(
      req('/api/auth/refresh', {
        method: 'POST',
        body: { provider: 'google', refresh_token: '1//refresh' },
      }),
      res,
    );

    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body).access_token).toBe('ya29.renewed');
    const form = new URLSearchParams(String(fetchStub.mock.calls[0]?.[1]?.body));
    expect(form.get('grant_type')).toBe('refresh_token');
    expect(form.get('client_secret')).toBe('google-client-secret');
  });

  it('reports a revoked grant so the app can drop its stored tokens', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(JSON.stringify({ error: 'invalid_grant', error_description: 'Token has been expired or revoked.' }), {
          status: 400,
        }),
      ),
    );

    const res = mockRes();
    await refreshHandler(
      req('/api/auth/refresh', {
        method: 'POST',
        body: { provider: 'google', refresh_token: '1//revoked' },
      }),
      res,
    );

    expect(res.statusCode).toBe(400);
    expect(JSON.parse(res.body).error).toBe('invalid_grant');
  });
});

describe('configuration', () => {
  it('defaults the public URL and derives the callback from it', () => {
    delete process.env.AUTH_PUBLIC_URL;
    const config = readConfig();
    expect(config.publicUrl).toBe('https://traspotify.vercel.app');
    expect(callbackUri(config)).toBe('https://traspotify.vercel.app/api/auth/google/callback');
  });

  it('builds an authorize URL that carries no secret', () => {
    const url = new URL(
      buildGoogleAuthorizeUrl({
        clientId: 'id',
        redirectUri: 'https://example.com/cb',
        state: STATE,
        codeChallenge: 'challenge',
      }),
    );
    expect(url.searchParams.get('client_id')).toBe('id');
    expect(url.searchParams.get('code_challenge')).toBe('challenge');
    expect(url.searchParams.get('scope')).toContain('youtube.readonly');
    expect(url.toString()).not.toContain('client_secret');
  });

  it('reads a cookie out of a header with other cookies in it', () => {
    expect(parseCookieHeader('a=1; tp_oauth_pending=sealed-value; b=2', STATE_COOKIE)).toBe('sealed-value');
    expect(parseCookieHeader('a=1', STATE_COOKIE)).toBeNull();
    expect(parseCookieHeader(undefined, STATE_COOKIE)).toBeNull();
    expect(clearedStateCookie()).toContain('Max-Age=0');
  });

  it('compares secrets without throwing on a missing side', () => {
    expect(secretMatches('abc', 'abc')).toBe(true);
    expect(secretMatches('abc', 'abd')).toBe(false);
    expect(secretMatches(undefined, 'abc')).toBe(false);
    expect(secretMatches('abc', null)).toBe(false);
  });
});
