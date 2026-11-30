// Diagnostic: test Gemini models - both streaming and non-streaming
module.exports = async function(req, res) {
  if (req.method !== 'GET') return res.status(405).end();
  const keys = [process.env.GEMINI_API_KEY_1, process.env.GEMINI_API_KEY_2, process.env.GEMINI_API_KEY_3].filter(Boolean);
  if (!keys.length) return res.status(503).json({ error: 'No API keys configured' });

  const key = keys[0];
  const results = { keyPrefix: key.slice(0, 10) + '...', tests: [] };

  // Test models with non-streaming first
  const testModels = [
    'gemini-3.8-flash',
    'gemini-3.5-flash',
    'gemini-flash-latest',
    'gemini-3.1-pro-preview',
    'gemini-3.6-flash',
  ];

  for (const model of testModels) {
    const test = { model };

    // Test 1: Non-streaming generateContent
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: 'Say hello in one word' }] }] })
      });
      test.nonStreamStatus = r.status;
      if (r.ok) {
        const body = await r.json();
        test.nonStreamOk = true;
        test.responseText = body?.candidates?.[0]?.content?.parts?.[0]?.text || '(empty)';
        test.hasCandidates = !!(body?.candidates?.length);
      } else {
        test.nonStreamOk = false;
        test.nonStreamError = (await r.text()).slice(0, 300);
      }
    } catch (e) {
      test.nonStreamError = e.message;
    }

    // Test 2: Streaming streamGenerateContent
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: 'Say hello in one word' }] }] })
      });
      test.streamStatus = r.status;
      if (r.ok) {
        const text = await r.text();
        test.streamOk = true;
        test.streamResponse = text.slice(0, 500);
        // Count data lines
        test.dataLines = (text.match(/^data:/gm) || []).length;
      } else {
        test.streamOk = false;
        test.streamError = (await r.text()).slice(0, 300);
      }
    } catch (e) {
      test.streamError = e.message;
    }

    results.tests.push(test);
    if (test.nonStreamOk && test.streamOk) break; // Found working model, stop
  }

  res.json(results);
};
