import crypto from 'node:crypto';

/**
 * Traspotify Admin-Controlled App Updates API
 *
 * - GET    /api/update                 -> Active update for public clients (?platform=android|web|all)
 * - GET    /api/update?all=1           -> Active update + history (requires x-admin-password)
 * - POST   /api/update                 -> Verify admin password ({ action: "verify" }) OR publish new update
 * - DELETE /api/update?id=<uuid>       -> Delete specific update (requires x-admin-password)
 * - DELETE /api/update                 -> Delete all active updates (requires x-admin-password)
 */

const VALID_PLATFORMS = new Set(['all', 'android', 'web']);

function setCors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-admin-password');
  res.setHeader('Cache-Control', 'no-store, max-age=0');
}

function getEnv() {
  const supabaseUrl = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  const adminPassword = process.env.ADMIN_PASSWORD || '';
  return { supabaseUrl, serviceKey, adminPassword };
}

function verifyAdmin(req, adminPassword) {
  if (!adminPassword) return false;
  const provided = String(req.headers['x-admin-password'] || '');
  if (!provided) return false;
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(adminPassword, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

async function sbFetch(path, { method = 'GET', body, prefer } = {}) {
  const { supabaseUrl, serviceKey } = getEnv();
  if (!supabaseUrl || !serviceKey) {
    throw new Error('Server storage is not configured (missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY).');
  }
  const headers = {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
    'Content-Type': 'application/json',
  };
  if (prefer) headers.Prefer = prefer;

  const response = await fetch(`${supabaseUrl}/rest/v1/${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  const text = await response.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }
  if (!response.ok) {
    const detail = typeof data === 'object' && data && data.message ? data.message : String(data || response.statusText);
    throw new Error(`Supabase error (${response.status}): ${detail}`);
  }
  return data;
}

async function readJsonBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string' && req.body.trim()) return JSON.parse(req.body);
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  return raw ? JSON.parse(raw) : {};
}

function isSafeHttpUrl(value) {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export default async function handler(req, res) {
  setCors(res);

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  const { adminPassword } = getEnv();
  const url = new URL(req.url || '/api/update', 'http://localhost');

  try {
    // ── GET ────────────────────────────────────────────────────────────────────
    if (req.method === 'GET') {
      const wantAll = url.searchParams.get('all') === '1';

      if (wantAll) {
        if (!verifyAdmin(req, adminPassword)) {
          return res.status(401).json({ error: 'លេខសម្ងាត់ Admin មិនត្រឹមត្រូវទេ (Unauthorized)' });
        }
        const rows = await sbFetch('app_updates?select=*&order=created_at.desc&limit=30');
        const list = Array.isArray(rows) ? rows : [];
        const active = list.find((row) => row.is_active) || null;
        return res.status(200).json({ authenticated: true, active, items: list });
      }

      const rawPlatform = (url.searchParams.get('platform') || 'all').toLowerCase();
      const platform = VALID_PLATFORMS.has(rawPlatform) ? rawPlatform : 'all';

      let query = 'app_updates?select=id,title,version,message,link,platform,created_at,updated_at&is_active=eq.true';
      if (platform !== 'all') {
        query += `&platform=in.(all,${platform})`;
      }
      query += '&order=created_at.desc&limit=1';

      const rows = await sbFetch(query);
      const active = Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
      return res.status(200).json({ update: active });
    }

    // ── POST (Admin Verify or Publish Update) ─────────────────────────────────
    if (req.method === 'POST') {
      if (!verifyAdmin(req, adminPassword)) {
        return res.status(401).json({ error: 'លេខសម្ងាត់ Admin មិនត្រឹមត្រូវទេ (Unauthorized)' });
      }

      const body = await readJsonBody(req);

      if (body.action === 'verify') {
        return res.status(200).json({ ok: true });
      }

      const title = String(body.title || 'មានកំណែថ្មី (New Update)').trim().slice(0, 120);
      const version = String(body.version || '').trim().slice(0, 40);
      const message = String(body.message || '').trim().slice(0, 2000);
      const link = String(body.link || '').trim().slice(0, 1000);
      const platform = VALID_PLATFORMS.has(String(body.platform || 'all').toLowerCase())
        ? String(body.platform || 'all').toLowerCase()
        : 'all';

      if (!message) {
        return res.status(400).json({ error: 'សូមបញ្ចូលសារជូនដំណឹង (Message is required).' });
      }
      if (!link || !isSafeHttpUrl(link)) {
        return res.status(400).json({ error: 'សូមបញ្ចូលតំណ Link ត្រឹមត្រូវ (http:// ឬ https://).' });
      }

      // Deactivate previous active updates so only the latest published update is shown.
      const deactivateFilter =
        platform === 'all' ? 'is_active=eq.true' : `is_active=eq.true&platform=in.(all,${platform})`;

      await sbFetch(`app_updates?${deactivateFilter}`, {
        method: 'PATCH',
        body: { is_active: false, updated_at: new Date().toISOString() },
      });

      const inserted = await sbFetch('app_updates', {
        method: 'POST',
        prefer: 'return=representation',
        body: {
          title: title || 'មានកំណែថ្មី (New Update)',
          version,
          message,
          link,
          platform,
          is_active: true,
        },
      });

      const update = Array.isArray(inserted) ? inserted[0] : inserted;
      return res.status(201).json({ ok: true, update });
    }

    // ── DELETE (Admin Delete Update) ──────────────────────────────────────────
    if (req.method === 'DELETE') {
      if (!verifyAdmin(req, adminPassword)) {
        return res.status(401).json({ error: 'លេខសម្ងាត់ Admin មិនត្រឹមត្រូវទេ (Unauthorized)' });
      }

      const id = (url.searchParams.get('id') || '').trim();
      const filter = id ? `id=eq.${encodeURIComponent(id)}` : 'is_active=eq.true';

      await sbFetch(`app_updates?${filter}`, { method: 'DELETE' });
      return res.status(200).json({ ok: true, deleted: id || 'active' });
    }

    return res.status(405).json({ error: 'Method Not Allowed' });
  } catch (err) {
    console.error('[/api/update] Error:', err);
    return res.status(500).json({ error: err instanceof Error ? err.message : 'Internal server error' });
  }
}
