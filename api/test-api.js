// Quick test: simplest possible Gemini API call
module.exports = async function(req, res) {
  if (req.method !== 'GET') return res.status(405).end();
  const keys = [process.env.GEMINI_API_KEY_1, process.env.GEMINI_API_KEY_2, process.env.GEMINI_API_KEY_3].filter(Boolean);
  if (!keys.length) return res.json({ error: 'No API keys' });

  const key = keys[0];
  const results = { keyPrefix: key.slice(0, 10) + '...' };

  // Test 1: Simplest non-streaming call (no systemInstruction)
  try {
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: 'Say hello' }] }] })
    });
    results.test1_status = r.status;
    results.test1_body = await r.text();
  } catch (e) {
    results.test1_error = e.message;
  }

  // Test 2: With systemInstruction
  try {
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: 'You are a helpful assistant.' }] },
        contents: [{ role: 'user', parts: [{ text: 'Say hello' }] }]
      })
    });
    results.test2_status = r.status;
    results.test2_body = (await r.text()).slice(0, 500);
  } catch (e) {
    results.test2_error = e.message;
  }

  // Test 3: Streaming with simplest call
  try {
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:streamGenerateContent?alt=sse', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: 'Say hello' }] }] })
    });
    results.test3_status = r.status;
    results.test3_body = (await r.text()).slice(0, 500);
  } catch (e) {
    results.test3_error = e.message;
  }

  res.json(results);
};
