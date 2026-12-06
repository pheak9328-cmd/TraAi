/*
 * Traspotify Service Worker
 * - Instant repeat startup via Cache-First for immutable /assets/* & fonts
 * - Stale-While-Revalidate for navigation shell so the app paints immediately
 * - Bounded artwork cache (max 150 covers) for smooth scrolling
 * - Silent activation — NEVER pops up any automatic update prompt
 * - Always bypasses /api/* and audio/video media streams
 */

const SHELL_CACHE = 'traspotify-shell-v8';
const ASSET_CACHE = 'traspotify-assets-v1';
const ART_CACHE = 'traspotify-art-v1';
const MAX_ART_ENTRIES = 150;

const SHELL_PRECACHE = ['/', '/index.html', '/favicon.svg', '/manifest.webmanifest'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(SHELL_PRECACHE).catch(() => undefined))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  const keep = new Set([SHELL_CACHE, ASSET_CACHE, ART_CACHE]);
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => !keep.has(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

function isArtworkUrl(url) {
  return (
    url.hostname.endsWith('googleusercontent.com') ||
    url.hostname === 'i.ytimg.com' ||
    url.hostname.endsWith('.scdn.co')
  );
}

function isMediaStream(url) {
  return (
    url.hostname.includes('googlevideo.com') ||
    /\.(m3u8|mp4|webm|m4a|mp3|ogg|ts)(\?|$)/i.test(url.pathname)
  );
}

async function trimCache(cacheName, maxItems) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  if (keys.length <= maxItems) return;
  const excess = keys.slice(0, keys.length - maxItems);
  await Promise.all(excess.map((req) => cache.delete(req)));
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  // Never intercept API calls (including /api/update & /api/download), static pages, or media streams.
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname === '/apk' ||
    url.pathname === '/apk/' ||
    url.pathname === '/download' ||
    url.pathname === '/download/' ||
    url.pathname === '/download.html' ||
    url.pathname === '/privacy' ||
    url.pathname === '/privacy/' ||
    url.pathname === '/privacy.html' ||
    url.pathname === '/convert' ||
    url.pathname === '/convert/' ||
    url.pathname === '/convert.html' ||
    isMediaStream(url)
  ) {
    return;
  }

  // 1. Navigation requests: Stale-While-Revalidate against the app shell.
  if (req.mode === 'navigate') {
    event.respondWith(
      (async () => {
        const cache = await caches.open(SHELL_CACHE);
        const cached = (await cache.match('/index.html')) || (await cache.match('/'));
        const networkPromise = fetch(req)
          .then((res) => {
            if (res.ok) cache.put('/index.html', res.clone());
            return res;
          })
          .catch(() => cached);
        return cached || networkPromise;
      })(),
    );
    return;
  }

  // 2. Immutable hashed bundles, fonts, and icons: Cache-First (0ms repeat load).
  const isSameOriginAsset =
    url.origin === self.location.origin &&
    (url.pathname.startsWith('/assets/') ||
      url.pathname.startsWith('/models/') ||
      url.pathname === '/favicon.svg' ||
      url.pathname === '/manifest.webmanifest');
  const isGoogleFont = url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com';

  if (isSameOriginAsset || isGoogleFont) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(ASSET_CACHE);
        const cached = await cache.match(req);
        if (cached) return cached;
        const res = await fetch(req);
        if (res.ok || res.type === 'opaque') {
          cache.put(req, res.clone());
        }
        return res;
      })(),
    );
    return;
  }

  // 3. Album & track artwork: Cache-First with LRU cap for buttery scrolling.
  if (isArtworkUrl(url)) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(ART_CACHE);
        const cached = await cache.match(req);
        if (cached) return cached;
        const res = await fetch(req);
        if (res.ok || res.type === 'opaque') {
          cache.put(req, res.clone());
          trimCache(ART_CACHE, MAX_ART_ENTRIES).catch(() => undefined);
        }
        return res;
      })(),
    );
  }
});
