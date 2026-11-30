// Quick test: try all 3 keys × top models
module.exports = async function(req, res) {
  if (req.method !== 'GET') return res.status(405).end();
  const keys = [process.env.GEMINI_API_KEY_1, process.env.GEMINI_API_KEY_2, process.env.GEMINI_API_KEY_3].filter(Boolean);
  if (!keys.length) return res.json({ error: 'No API keys' });
  const models = ['gemini-3.5-flash','gemini-3.6-flash','gemini-flash-latest'];
  const results = [];
  for (let ki = 0; ki < keys.length; ki++) {
    for (const model of models) {
      try {
        const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/'+model+':generateContent', {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-goog-api-key': keys[ki] },
          body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: 'Say OK' }] }] })
        });
        const body = await r.text();
        const text = r.ok ? (JSON.parse(body)?.candidates?.[0]?.content?.parts?.[0]?.text || '(empty)') : '';
        results.push({ key: 'key'+(ki+1), model, status: r.status, ok: r.ok, text, err: r.ok?'':body.slice(0,150) });
        if (r.ok) return res.json({ winner: {key:'key'+(ki+1), model}, results });
      } catch (e) {
        results.push({ key: 'key'+(ki+1), model, error: e.message });
      }
    }
  }
  res.json({ winner: null, results });
};
