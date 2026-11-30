// Quick test: try multiple models
module.exports = async function(req, res) {
  if (req.method !== 'GET') return res.status(405).end();
  const keys = [process.env.GEMINI_API_KEY_1, process.env.GEMINI_API_KEY_2, process.env.GEMINI_API_KEY_3].filter(Boolean);
  if (!keys.length) return res.json({ error: 'No API keys' });
  const key = keys[0];
  const models = ['gemini-3.5-flash','gemini-3.6-flash','gemini-3.7-flash','gemini-flash-latest','gemini-3.8-flash','gemini-omni-flash-preview','gemini-omni-1.1-flash'];
  const results = [];
  for (const model of models) {
    try {
      const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/'+model+':generateContent', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: 'Say OK' }] }] })
      });
      const body = await r.text();
      const text = r.ok ? (JSON.parse(body)?.candidates?.[0]?.content?.parts?.[0]?.text || '(empty)') : '';
      results.push({ model, status: r.status, ok: r.ok, text, error: r.ok ? '' : body.slice(0, 200) });
      if (r.ok) break;
    } catch (e) {
      results.push({ model, error: e.message });
    }
  }
  res.json({ results });
};
