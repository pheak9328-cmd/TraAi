// Diagnostic: list available Gemini models
module.exports = async function(req, res) {
  if (req.method !== 'GET') return res.status(405).end();
  const keys = [process.env.GEMINI_API_KEY_1, process.env.GEMINI_API_KEY_2, process.env.GEMINI_API_KEY_3].filter(Boolean);
  if (!keys.length) return res.status(503).json({ error: 'No API keys configured' });

  const key = keys[0];
  const results = {};

  // List available models
  try {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${key}`);
    const body = await r.json();
    results.listStatus = r.status;
    results.models = (body.models || []).map(m => ({
      name: m.name,
      supportedMethods: (m.supportedGenerationMethods || []).filter(m => m.includes('generateContent'))
    })).filter(m => m.supportedMethods.length > 0);
  } catch (e) {
    results.listError = e.message;
  }

  // Test specific models
  const testModels = [
    'gemini-2.5-flash',
    'gemini-2.5-pro',
    'gemini-2.0-flash',
    'gemini-2.0-flash-exp',
    'gemini-2.0-flash-lite-preview-02-05',
    'gemini-1.5-flash',
    'gemini-1.5-pro',
    'gemini-1.5-flash-latest',
    'gemini-1.0-pro',
  ];

  results.tests = [];
  for (const model of testModels) {
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: 'Say OK' }] }] })
      });
      const body = await r.text();
      results.tests.push({
        model,
        status: r.status,
        ok: r.ok,
        response: body.slice(0, 200)
      });
      if (r.ok) break; // Found a working model, stop testing
    } catch (e) {
      results.tests.push({ model, error: e.message });
    }
  }

  res.json(results);
};
