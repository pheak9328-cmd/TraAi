// Direct 1-click APK download & live release metadata endpoint for Traspotify & Tra Create.
// Redirects directly to the latest binary .apk asset so users download immediately without
// ever visiting a GitHub web page.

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
    fallbackVersion: 'v1.10.19',
    fallbackSizeBytes: 36288986,
    fallbackUrl:
      'https://github.com/pheak9328-cmd/TraAi/releases/download/v1.10.19/Traspotify-v1.10.19_arm64-v8a.apk',
    // Used when the API call fails and the visitor asked for ?abi=universal
    // (or for a 32-bit build, which is smaller than the arm64 one).
    fallbackByAbi: {
      universal: {
        sizeBytes: 50428530,
        url: 'https://github.com/pheak9328-cmd/TraAi/releases/download/v1.10.19/Traspotify.apk',
      },
      armv7: {
        sizeBytes: 29587040,
        url: 'https://github.com/pheak9328-cmd/TraAi/releases/download/v1.10.19/Traspotify-v1.10.19_armeabi-v7a.apk',
      },
    },
  },
  tracreate: {
    name: 'Tra Create',
    repo: 'pheak9328-cmd/Tra-Create',
    assetName: 'Tra-Create.apk',
    fallbackVersion: 'v2.0.0',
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

async function resolveLatestRelease(appKey, abi = 'arm64') {
  const app = APPS[appKey] || APPS.traspotify;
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
    };
  } catch {
    return fallback;
  }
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
      downloadUrl:
        appKey === 'tracreate'
          ? '/api/download?app=tracreate'
          : `/api/download${abi === 'arm64' ? '' : `?abi=${abi}`}`,
    });
  }

  // Redirect directly to the binary APK download URL (no GitHub web UI shown).
  res.setHeader('Cache-Control', 'public, s-maxage=180, stale-while-revalidate=600');
  res.setHeader('Location', info.directUrl);
  return res.status(302).end();
}
