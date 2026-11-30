const crypto = require('crypto');
const URL_BASE = 'https://fbsifumiaxuxrivibhyt.supabase.co';
const PUBLIC_KEY = 'sb_publishable_2fVp2HCqpKZgUxq5OuU0OQ_erI21xlg';

function hashKey(key) {
  return crypto.createHash('sha256').update(key).digest('hex');
}

function generateApiKey() {
  const prefix = 'trai_';
  const random = crypto.randomBytes(32).toString('base64url');
  return prefix + random;
}

module.exports = async function (req, res) {
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,DELETE,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');
    return res.status(204).end();
  }

  const authHeader = req.headers.authorization || '';
  const token = authHeader.replace(/^Bearer\s+/i, '');
  if (!token) return res.status(401).json({ error: 'Authentication required' });

  // Verify user token
  let userId;
  try {
    const r = await fetch(URL_BASE + '/auth/v1/user', {
      headers: { apikey: PUBLIC_KEY, Authorization: 'Bearer ' + token }
    });
    if (!r.ok) return res.status(401).json({ error: 'Invalid token' });
    const user = await r.json();
    userId = user.id;
  } catch {
    return res.status(401).json({ error: 'Authentication failed' });
  }

  const headers = {
    'Content-Type': 'application/json',
    apikey: PUBLIC_KEY,
    Authorization: 'Bearer ' + token,
    Prefer: 'return=representation'
  };

  try {
    // GET - List API keys
    if (req.method === 'GET') {
      const r = await fetch(URL_BASE + '/rest/v1/api_keys?user_id=eq.' + userId + '&select=id,key_prefix,name,is_active,rate_limit,requests_count,last_used_at,created_at&order=created_at.desc', { headers });
      if (!r.ok) return res.status(500).json({ error: 'Failed to fetch keys' });
      const keys = await r.json();
      res.setHeader('Access-Control-Allow-Origin', '*');
      return res.json({ keys });
    }

    // POST - Create API key
    if (req.method === 'POST') {
      const name = (req.body?.name || 'Default').slice(0, 50);
      const rawKey = generateApiKey();
      const keyHash = hashKey(rawKey);
      const keyPrefix = rawKey.slice(0, 12) + '...';

      const r = await fetch(URL_BASE + '/rest/v1/api_keys', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          user_id: userId,
          key_hash: keyHash,
          key_prefix: keyPrefix,
          name: name,
          is_active: true,
          rate_limit: 100,
          requests_count: 0
        })
      });

      if (!r.ok) {
        const err = await r.text();
        return res.status(500).json({ error: 'Failed to create key', details: err });
      }

      const created = await r.json();
      res.setHeader('Access-Control-Allow-Origin', '*');
      return res.json({
        key: rawKey,
        id: created[0]?.id,
        name: name,
        warning: 'Save this key now — you will not see it again!'
      });
    }

    // DELETE - Revoke API key
    if (req.method === 'DELETE') {
      const keyId = req.query?.id;
      if (!keyId) return res.status(400).json({ error: 'Key ID required' });

      const r = await fetch(URL_BASE + '/rest/v1/api_keys?id=eq.' + keyId + '&user_id=eq.' + userId, {
        method: 'DELETE',
        headers
      });

      if (!r.ok) return res.status(500).json({ error: 'Failed to delete key' });
      res.setHeader('Access-Control-Allow-Origin', '*');
      return res.json({ success: true });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
};
