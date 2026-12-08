// Direct 1-click APK download & live release metadata endpoint for Traspotify & Tra Create.
// Serves the binary from our own domain whenever we have a copy, so the button
// keeps working even when a hosting account behind one of the mirrors goes away.
// Only falls back to a GitHub release asset for ABIs we do not self-host.

const SITE = 'https://traspotify.vercel.app';

const APPS = {
  traspotify: {
    name: 'Traspotify',
    repo: 'pheak9328-cmd/TraAi',
    assetName: 'Traspotify.apk',
    // Per-ABI splits are roughly a quarter smaller than the universal APK,
    // because the universal one carries both arm64-v8a and armeabi-v7a native
    // libraries. Every phone made since ~2017 is arm64, so that is what the
    // button serves; `?abi=universal` stays reachable for the rest.
    abiSuffix: { arm64: '_arm64-v8a', armv7: '_armeabi-v7a' },
    // Our own copy of the current release, committed under
    // web/app/public/apk/ and served straight from this domain (Vercel CDN,
    // immutable cache, no redirect, no third party in the path).
    // `ci/publish-selfhosted-apk.sh` refreshes it on every release; the size
    // and version below are rewritten by the same script.
    selfHosted: {
      arm64: {
        path: '/apk/traspotify-arm64.apk',
        sizeBytes: 36290010,
        version: 'v1.10.23',
      },
    },
    fallbackVersion: 'v1.10.23',
    fallbackSizeBytes: 36290010,
    fallbackUrl:
      'https://github.com/pheak9328-cmd/TraAi/releases/download/v1.10.23/Traspotify-v1.10.23_arm64-v8a.apk',
    // Used when the API call fails and the visitor asked for ?abi=universal
    // (or for a 32-bit build, which is smaller than the arm64 one).
    fallbackByAbi: {
      universal: {
        sizeBytes: 50429554,
        url: 'https://github.com/pheak9328-cmd/TraAi/releases/download/v1.10.23/Traspotify.apk',
      },
      armv7: {
        sizeBytes: 29588064,
        url: 'https://github.com/pheak9328-cmd/TraAi/releases/download/v1.10.23/Traspotify-v1.10.23_armeabi-v7a.apk',
      },
    },
  },
  tracreate: {
    name: 'Tra Create',
    repo: 'pheak9328-cmd/Tra-Create',
    assetName: 'Tra-Create.apk',
    fallbackVersion: 'v1.10.23',
    fallbackSizeBytes: 1298417,
    fallbackUrl: 'https://github.com/pheak9328-cmd/Tra-Create/releases/latest/download/Tra-Create.apk',
  },
};

function formatMb(bytes) {
  if (!bytes || !Number.isFinite(bytes)) return '';
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// Our own APK assets only: a release also carries the TV app
// (TraspotifyTV-…), the watch app and the Automix weights.
function ours(asset, assetName) {
  const name = typeof asset?.name === 'string' ? asset.name : '';
  const lower = name.toLowerCase();
  if (!lower.endsWith('.apk')) return false;
  if (lower.includes('tv') || lower.includes('wear')) return false;
  return name === assetName || lower.startsWith('traspotify-');
}

function pickApk(assets, app, abi) {
  const suffix = abi !== 'universal' ? app.abiSuffix?.[abi] : null;
  if (suffix) {
    const split = assets.find(
      (a) => ours(a, app.assetName) && a.name.toLowerCase().includes(suffix),
    );
    if (split?.browser_download_url) return split;
  }
  const universal = assets.find((a) => a.name === app.assetName);
  if (universal?.browser_download_url) return universal;
  // No universal file (older releases only shipped versioned ones): take a
  // versioned APK with no ABI suffix.
  return assets.find(
    (a) =>
      ours(a, app.assetName) &&
      !/_arm64-v8a|_armeabi-v7a|x86/i.test(a.name) &&
      a.browser_download_url,
  );
}

function selfHosted(app, appKey, abi) {
  const copy = app.selfHosted?.[abi];
  if (!copy) return null;
  return {
    app: appKey,
    name: app.name,
    version: copy.version || app.fallbackVersion,
    filename: copy.path.split('/').pop(),
    sizeBytes: copy.sizeBytes,
    sizeLabel: formatMb(copy.sizeBytes),
    publishedAt: null,
    // Relative on purpose: the redirect stays on whatever host served the
    // request, so no extra DNS/TLS hop to another origin.
    directUrl: copy.path,
    mirror: 'self',
  };
}

async function fromGitHub(app, appKey, abi) {
  const abiFallback = app.fallbackByAbi?.[abi];
  const fallbackSize = abiFallback?.sizeBytes || app.fallbackSizeBytes;
  const fallback = {
    app: appKey,
    name: app.name,
    version: app.fallbackVersion,
    filename: abiFallback ? abiFallback.url.split('/').pop() : app.assetName,
    sizeBytes: fallbackSize,
    sizeLabel: formatMb(fallbackSize),
    publishedAt: null,
    directUrl: abiFallback?.url || app.fallbackUrl,
    mirror: 'release-pinned',
  };

  try {
    const res = await fetch(`https://api.github.com/repos/${app.repo}/releases/latest`, {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'Traspotify-Web-Downloader',
      },
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return fallback;
    const data = await res.json();
    const assets = Array.isArray(data.assets) ? data.assets : [];
    const apk = pickApk(assets, app, abi);

    if (!apk || !apk.browser_download_url) return fallback;

    return {
      app: appKey,
      name: app.name,
      version: data.tag_name || app.fallbackVersion,
      filename: apk.name || app.assetName,
      sizeBytes: apk.size || app.fallbackSizeBytes,
      sizeLabel: formatMb(apk.size || app.fallbackSizeBytes),
      publishedAt: data.published_at || null,
      directUrl: apk.browser_download_url,
      mirror: 'release',
    };
  } catch {
    return fallback;
  }
}

async function resolveLatestRelease(appKey, abi = 'arm64') {
  const app = APPS[appKey] || APPS.traspotify;
  // Self-hosted first: it is our own domain, one hop, and it cannot be taken
  // away with somebody else's account. GitHub is only consulted for the ABIs
  // we do not keep a copy of.
  return selfHosted(app, appKey, abi) || (await fromGitHub(app, appKey, abi));
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  const rawApp = String(req.query?.app || 'traspotify').toLowerCase();
  const appKey = rawApp === 'tracreate' || rawApp === 'tra-create' ? 'tracreate' : 'traspotify';
  const wantInfo = req.query?.info === '1' || req.query?.info === 'true';
  const rawAbi = String(req.query?.abi || 'arm64').toLowerCase();
  const abi = rawAbi === 'universal' || rawAbi === 'armv7' ? rawAbi : 'arm64';

  const info = await resolveLatestRelease(appKey, abi);

  if (wantInfo) {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
    return res.status(200).json({
      app: info.app,
      name: info.name,
      version: info.version,
      filename: info.filename,
      sizeBytes: info.sizeBytes,
      sizeLabel: info.sizeLabel,
      publishedAt: info.publishedAt,
      abi,
      mirror: info.mirror,
      // Absolute, so a caller on another origin can link straight to the
      // binary on our own host — one request, no redirect and no third party.
      directUrl: info.directUrl.startsWith('/') ? `${SITE}${info.directUrl}` : info.directUrl,
      downloadUrl:
        appKey === 'tracreate'
          ? '/api/download?app=tracreate'
          : `/api/download${abi === 'arm64' ? '' : `?abi=${abi}`}`,
    });
  }

  // 302 to the binary (same origin for the self-hosted copy, no GitHub web UI).
  res.setHeader('Cache-Control', 'public, s-maxage=180, stale-while-revalidate=600');
  res.setHeader('Location', info.directUrl);
  return res.status(302).end();
}
