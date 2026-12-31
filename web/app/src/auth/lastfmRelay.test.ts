import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import lastfmHandler, {
  ALLOWED_METHODS,
  LASTFM_ENDPOINT,
  md5Hex,
  readFormBody,
  signParams,
} from '../../../api/lastfm.js';

/**
 * The Last.fm signing relay: the half of scrobbling that holds a secret.
 *
 * What matters here is not that a request reaches Last.fm but that the secret
 * does not leave, that the endpoint cannot be turned into a signing service for
 * other calls, and that a password login can never be routed through it.
 */

const API_KEY = 'lastfm-api-key';
const SECRET = 'lastfm-client-secret';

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

function req(body: unknown, method = 'POST') {
  return { method, url: '/api/lastfm', headers: {}, body } as any;
}

beforeEach(() => {
  process.env.LASTFM_API_KEY = API_KEY;
  process.env.LASTFM_SECRET = SECRET;
});

afterEach(() => {
  delete process.env.LASTFM_API_KEY;
  delete process.env.LASTFM_SECRET;
  vi.unstubAllGlobals();
});

/** Last.fm's own rule, written out again so the test is not the code under test. */
function expectedSig(params: Record<string, string>): string {
  const joined = Object.keys(params)
    .filter((key) => !['api_sig', 'format', 'callback'].includes(key))
    .sort()
    .map((key) => key + params[key])
    .join('');
  return md5Hex(joined + SECRET);
}

describe('signing', () => {
  it('matches the published algorithm, ignoring api_sig and format', () => {
    const params = {
      method: 'track.scrobble',
      artist: 'Boards of Canada',
      track: 'Roygbiv',
      timestamp: '1735689600',
      sk: 'session-key',
    };
    // The relay adds api_key before signing, so sign the same set here.
    const signed = { ...params, api_key: API_KEY };
    const sig = signParams(signed, SECRET);

    expect(sig).toBe(expectedSig(signed));
    expect(sig).toMatch(/^[0-9a-f]{32}$/);
    // Sorted by key, so the order the fields arrived in does not matter.
    const reordered = {
      api_key: API_KEY,
      sk: params.sk,
      timestamp: params.timestamp,
      track: params.track,
      artist: params.artist,
      method: params.method,
    };
    expect(signParams(reordered, SECRET)).toBe(sig);
    // …but a different secret is a different signature.
    expect(signParams(signed, 'another-secret')).not.toBe(sig);
  });

  it('accepts a form body, a JSON body and an already-parsed object', () => {
    expect(readFormBody(req('method=track.scrobble&artist=A&track=B'))).toEqual({
      method: 'track.scrobble',
      artist: 'A',
      track: 'B',
    });
    expect(readFormBody(req('{"method":"user.getInfo","user":"x"}'))).toEqual({
      method: 'user.getInfo',
      user: 'x',
    });
    expect(readFormBody(req({ method: 'user.getInfo' }))).toEqual({ method: 'user.getInfo' });
    expect(readFormBody(req(''))).toBeNull();
  });
});

describe('POST /api/lastfm', () => {
  it('signs with this deployment’s secret and answers with Last.fm’s own JSON', async () => {
    const fetchStub = vi.fn(async (_url: any, _init?: any) =>
      new Response(JSON.stringify({ scrobbles: { '@attr': { accepted: 1 } } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchStub);

    const res = mockRes();
    await lastfmHandler(
      req('method=track.scrobble&artist=Boards+of+Canada&track=Roygbiv&timestamp=1735689600&sk=session-key'),
      res,
    );

    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body).scrobbles['@attr'].accepted).toBe(1);

    const [url, init] = fetchStub.mock.calls[0]!;
    expect(String(url)).toBe(LASTFM_ENDPOINT);
    const form = new URLSearchParams(String(init?.body));
    expect(form.get('api_key')).toBe(API_KEY);
    expect(form.get('format')).toBe('json');
    expect(form.get('artist')).toBe('Boards of Canada');
    expect(form.get('api_sig')).toBe(expectedSig({
      method: 'track.scrobble',
      artist: 'Boards of Canada',
      track: 'Roygbiv',
      timestamp: '1735689600',
      sk: 'session-key',
      api_key: API_KEY,
    }));
    // The secret is nowhere in the request, the response, or the headers.
    expect(String(init?.body)).not.toContain(SECRET);
    expect(res.body).not.toContain(SECRET);
    expect(JSON.stringify(res.headers)).not.toContain(SECRET);
  });

  it('overrides a client-supplied api_key with its own', async () => {
    const fetchStub = vi.fn(async (_url: any, _init?: any) => new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', fetchStub);

    const res = mockRes();
    await lastfmHandler(req('method=user.getInfo&api_key=somebody-elses-key&user=x'), res);
    expect(res.statusCode).toBe(200);

    const form = new URLSearchParams(String(fetchStub.mock.calls[0]?.[1]?.body));
    expect(form.get('api_key')).toBe(API_KEY);
    // A signature the client made up is discarded, never forwarded.
    expect(form.get('api_sig')).not.toBe('client-made-signature');
  });

  it('refuses a method that would make it a signing service', async () => {
    const fetchStub = vi.fn();
    vi.stubGlobal('fetch', fetchStub);

    for (const method of ['track.love', 'album.addTags', 'user.getTopArtists']) {
      const res = mockRes();
      await lastfmHandler(req(`method=${method}`), res);
      expect(res.statusCode).toBe(400);
      expect(JSON.parse(res.body).error).toBe('method_not_allowed');
    }
    expect(fetchStub).not.toHaveBeenCalled();
  });

  it('refuses a password login outright', async () => {
    const fetchStub = vi.fn();
    vi.stubGlobal('fetch', fetchStub);

    const res = mockRes();
    await lastfmHandler(req('method=auth.getMobileSession&username=x&password=hunter2'), res);

    expect(res.statusCode).toBe(400);
    expect(ALLOWED_METHODS.has('auth.getMobileSession')).toBe(false);
    // The typo'd method never reaches Last.fm, so the password never leaves the app.
    expect(fetchStub).not.toHaveBeenCalled();
  });

  it('allows the browser token exchange, which carries no password', async () => {
    const fetchStub = vi.fn(async (_url: any, _init?: any) =>
      new Response(JSON.stringify({ session: { name: 'listener', key: 'session-key' } }), { status: 200 }),
    );
    vi.stubGlobal('fetch', fetchStub);

    const res = mockRes();
    await lastfmHandler(req('method=auth.getSession&token=token-from-lastfm'), res);
    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body).session.name).toBe('listener');
  });

  it('names the missing environment variable instead of failing obscurely', async () => {
    delete process.env.LASTFM_SECRET;
    const res = mockRes();
    await lastfmHandler(req('method=track.scrobble'), res);

    expect(res.statusCode).toBe(503);
    const body = JSON.parse(res.body);
    expect(body.error).toBe('not_configured');
    expect(body.missing).toEqual(['LASTFM_SECRET']);
  });

  it('reports an upstream failure as a gateway error, not as a scrobble', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"error":13}', { status: 500 })));
    const res = mockRes();
    await lastfmHandler(req('method=track.scrobble'), res);
    expect(res.statusCode).toBe(502);
  });

  it('answers GET with 405 and touches nothing', async () => {
    const fetchStub = vi.fn();
    vi.stubGlobal('fetch', fetchStub);
    const res = mockRes();
    await lastfmHandler(req(undefined, 'GET'), res);
    expect(res.statusCode).toBe(405);
    expect(fetchStub).not.toHaveBeenCalled();
  });
});
