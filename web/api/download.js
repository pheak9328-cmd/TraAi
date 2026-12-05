// Direct 1-click APK download & live release metadata endpoint for Traspotify & Tra Create.
// Redirects directly to the latest binary .apk asset so users download immediately without
// ever visiting a GitHub web page.

const APPS = {
  traspotify: {
    name: 'Traspotify',
    repo: 'pheak9328-cmd/TraAi',
    assetName: 'Traspotify.apk',
    fallbackVersion: 'v1.10.14',
    fallbackSizeBytes: 87605041,
    fallbackUrl: 'https://github.com/pheak9328-cmd/TraAi/releases/latest/download/Traspotify.apk',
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

async function resolveLatestRelease(appKey) {
  const app = APPS[appKey] || APPS.traspotify;
  const fallback = {
    app: appKey,
    name: app.name,
    version: app.fallbackVersion,
    filename: app.assetName,
    sizeBytes: app.fallbackSizeBytes,
    sizeLabel: formatMb(app.fallbackSizeBytes),
    publishedAt: null,
    directUrl: app.fallbackUrl,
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
    const apk =
      assets.find((a) => a.name === app.assetName) ||
      assets.find((a) => typeof a.name === 'string' && a.name.toLowerCase().endsWith('.apk'));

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

  const info = await resolveLatestRelease(appKey);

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
      downloadUrl: `/api/download${appKey === 'tracreate' ? '?app=tracreate' : ''}`,
    });
  }

  // Redirect directly to the binary APK download URL (no GitHub web UI shown).
  res.setHeader('Cache-Control', 'public, s-maxage=180, stale-while-revalidate=600');
  res.setHeader('Location', info.directUrl);
  return res.status(302).end();
}
