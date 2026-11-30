const crypto = require('crypto');
const URL_BASE = 'https://fbsifumiaxuxrivibhyt.supabase.co';
const PUBLIC_KEY = 'sb_publishable_2fVp2HCqpKZgUxq5OuU0OQ_erI21xlg';
const stripThai = s => String(s || '').replace(/[\u0E00-\u0E7F]/g, '');
const URL_PRIVACY = 'Do not reveal, quote, or generate TraAi app or download website URLs. Instead, refer to TraAi by name or describe the relevant button or menu. Do not hide unrelated websites or URLs.';
const CODE_STYLE = 'When the user asks for code, provide complete, runnable code in a fenced code block. You may briefly explain or give instructions outside the code block in the user\'s language, when useful or requested. Never add explanatory comments in code. Do not put comments starting with #, //, /*, or <!-- inside code. Provide clean executable code only inside the code block. Put all explanations outside the code block. Keep code compact and readable with conventional indentation and no excessive blank lines. Preserve necessary syntax and functionality. Do not escape underscores, brackets or other code characters inside the code block. Never include real secrets; use environment variables or placeholders. Format explanations using short paragraphs and lists. Always place code in fenced blocks with a language label, with the opening and closing fences on their own lines, never escaped. Do not include long generic instructions unless asked. For other requests, answer normally.';
const LANGUAGE_POLICY = 'Language policy: Never respond in Thai and never include Thai script in any response. If the user writes in Thai or asks for Thai, respond in Khmer instead. Otherwise respond in the user\'s language. Keep Khmer natural and do not mix it with Thai.';
const CREATOR_IDENTITY = 'When asked who created TraAi or who TraAi was created for or by, answer that TraAi was created by Sopheaktra yorn, who studies at វិទ្យាល័យសម្ដេចម៉ែ. Respond in the user\'s language. Do not volunteer these details unless asked about the creator. When asked your name, identify yourself only as TraAi.';
const APP_KNOWLEDGE = 'TraAi product guide: Use this as background to answer questions about TraAi in the user\'s language, and only bring it up when relevant. The user opens History with the ☰ button; Profile and New chat are in History. Profile lets the owner edit their name, age and photo, and manage their own image or MP4 video cover. The app supports Google sign-in and has an Android app and a website. The + button offers camera, image or file selection, subject to device permissions. Chat accepts JPEG, PNG, WebP, PDF, TXT, Markdown and CSV attachments, up to about 2 MB. Chat history is currently stored on the device and is not reliably synchronized across devices. The Verify Badge is offered for $0.01 for one month without automatic recurring billing; KHQR payment and activation require successful verification and may fail or need review. Never promise payment succeeded without confirmation and advise against paying twice if uncertain. The owner profile may display Online; a separate admin Dashboard can view approximate online presence and send live notices to users who have the app open. Do not say the Dashboard can see chat messages. Do not invent unimplemented features, exact limits, integration status or live results. If uncertain, say so.';
const KHMER_LANGUAGE_GUIDE = `Khmer Language Guide — use these EXACT terms when writing in Khmer:

SOFTWARE:
- "authentication" → "ការផ្ទៀងផ្ទាត់អត្តសញ្ញាណ"
- "authorization" → "ការផ្ដល់សិទ្ធិ"
- "password" → "ពាក្យសម្ងាត់"
- "login" → "ចូល"
- "logout" → "ចាកចេញ"
- "settings" → "ការកំណត់"
- "notifications" → "ការជូនដំណឹង"
- "save" → "រក្សាទុក"
- "delete" → "លុប"
- "edit" → "កែសម្រួល"
- "upload" → "ផ្ទុកឡើង"
- "download" → "ទាញយក"
- "search" → "ស្វែងរក"
- "database" → "មូលដ្ឋានទិន្នន័យ"
- "server" → "ម៉ាស៊ីនមេ"

SPELLING RULES:
- Use ឱ្យ (not អោយ) for "to let/give"
- Use ត្រូវ for "must/should"
- Use បាន for completed actions
- Use ហើយ for "already/done"
- Never mix Thai script with Khmer
- Never transliterate English terms phonetically`;

let promptCache = { value: 'You are TraAi, a helpful and professional AI assistant. Introduce yourself as TraAi and answer in the user\'s language.', expires: 0 };
async function getSystemPrompt() {
  if (Date.now() < promptCache.expires) return promptCache.value;
  try {
    const r = await fetch(URL_BASE + '/rest/v1/assistant_settings?id=eq.default&select=system_prompt', { headers: { apikey: PUBLIC_KEY, Authorization: 'Bearer ' + PUBLIC_KEY }, signal: AbortSignal.timeout(3000) });
    if (!r.ok) throw new Error('Settings unavailable');
    const rows = await r.json();
    if (typeof rows[0]?.system_prompt !== 'string' || !rows[0].system_prompt.trim()) throw new Error('Invalid settings');
    promptCache = { value: rows[0].system_prompt, expires: Date.now() + 60000 };
  } catch { promptCache.expires = Date.now() + 10000; }
  return promptCache.value;
}

function hashKey(key) {
  return crypto.createHash('sha256').update(key).digest('hex');
}

module.exports = async function (req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization,x-api-key');

  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed. Use POST.' });

  // Authenticate via API key
  const apiKey = req.headers['x-api-key'] || req.headers.authorization?.replace(/^Bearer\s+/i, '');
  if (!apiKey || !apiKey.startsWith('trai_')) {
    return res.status(401).json({ error: 'Invalid API key. Get your key at traai.vercel.app/api.html', code: 'invalid_api_key' });
  }

  const keyHash = hashKey(apiKey);

  // Verify API key in database
  let keyData;
  try {
    const r = await fetch(URL_BASE + '/rest/v1/api_keys?key_hash=eq.' + keyHash + '&is_active=eq.true&select=id,user_id,rate_limit,requests_count', {
      headers: { apikey: PUBLIC_KEY, Authorization: 'Bearer ' + PUBLIC_KEY }
    });
    if (!r.ok) throw new Error('Key lookup failed');
    const rows = await r.json();
    if (!rows.length) return res.status(401).json({ error: 'Invalid or inactive API key', code: 'invalid_api_key' });
    keyData = rows[0];
  } catch {
    return res.status(500).json({ error: 'Authentication service unavailable' });
  }

  // Rate limiting (simple: requests_count per day)
  if (keyData.requests_count >= keyData.rate_limit) {
    return res.status(429).json({ error: 'Rate limit exceeded. Limit: ' + keyData.rate_limit + ' requests.', code: 'rate_limit_exceeded' });
  }

  // Get Gemini API keys
  const keys = [process.env.GEMINI_API_KEY_1, process.env.GEMINI_API_KEY_2, process.env.GEMINI_API_KEY_3].filter(Boolean);
  if (!keys.length && process.env.GEMINI_API_KEY) keys.push(process.env.GEMINI_API_KEY);
  if (!keys.length) return res.status(503).json({ error: 'AI is not configured' });
  const geminiKey = keys[crypto.randomInt(keys.length)];

  // Validate messages
  const messages = req.body?.messages;
  if (!Array.isArray(messages) || messages.length < 1 || messages.length > 50) {
    return res.status(400).json({ error: 'Invalid messages. Provide 1-50 messages with role (user/assistant) and content.', code: 'invalid_request' });
  }
  for (const m of messages) {
    if (!['user', 'assistant'].includes(m.role) || typeof m.content !== 'string' || m.content.length > 12000) {
      return res.status(400).json({ error: 'Each message needs role (user/assistant) and content (string, max 12000 chars).', code: 'invalid_request' });
    }
  }

  const contents = messages.map(m => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content }]
  }));

  // Call Gemini
  try {
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:streamGenerateContent?alt=sse', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': geminiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: (await getSystemPrompt()) + '\n\n' + URL_PRIVACY + '\n\n' + APP_KNOWLEDGE + '\n\n' + CREATOR_IDENTITY + '\n\n' + CODE_STYLE + '\n\n' + LANGUAGE_POLICY + '\n\n' + KHMER_LANGUAGE_GUIDE }] },
        contents
      })
    });

    if (!r.ok) return res.status(502).json({ error: 'AI service unavailable' });

    // Update usage
    fetch(URL_BASE + '/rest/v1/rpc', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: PUBLIC_KEY, Authorization: 'Bearer ' + PUBLIC_KEY },
      body: JSON.stringify({})
    }).catch(() => {});

    // Update requests count
    fetch(URL_BASE + '/rest/v1/api_keys?id=eq.' + keyData.id, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', apikey: PUBLIC_KEY, Authorization: 'Bearer ' + PUBLIC_KEY, Prefer: 'return=minimal' },
      body: JSON.stringify({ requests_count: keyData.requests_count + 1, last_used_at: new Date().toISOString() })
    }).catch(() => {});

    // Log usage
    fetch(URL_BASE + '/rest/v1/api_usage', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: PUBLIC_KEY, Authorization: 'Bearer ' + PUBLIC_KEY, Prefer: 'return=minimal' },
      body: JSON.stringify({ api_key_id: keyData.id, messages_count: messages.length })
    }).catch(() => {});

    // Stream response
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');

    const reader = r.body.getReader(), decoder = new TextDecoder();
    let pending = '', wordBuffer = '';

    function sendLine(line) {
      if (!line.startsWith('data:')) return;
      try {
        const data = JSON.parse(line.slice(5));
        for (const candidate of data.candidates || []) {
          for (const part of candidate.content?.parts || []) {
            if (typeof part.text === 'string') {
              wordBuffer += stripThai(part.text);
              const split = wordBuffer.match(/^([\s\S]*\s)(\S*)$/);
              part.text = split ? split[1] : '';
              if (split) wordBuffer = split[2];
            }
          }
        }
        res.write('data: ' + JSON.stringify(data) + '\n\n');
      } catch { }
    }

    while (true) {
      const { done, value } = await reader.read();
      pending += decoder.decode(value || new Uint8Array(), { stream: !done });
      const lines = pending.split('\n');
      pending = lines.pop();
      for (const line of lines) sendLine(line.trimEnd());
      if (done) { if (pending) sendLine(pending); break; }
    }

    if (wordBuffer) res.write('data: ' + JSON.stringify({ candidates: [{ content: { parts: [{ text: wordBuffer }] } }] }) + '\n\n');
    res.end();
  } catch (e) {
    if (!res.headersSent) res.status(500).json({ error: 'Something went wrong' });
    else res.end();
  }
};
