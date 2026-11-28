const URL_BASE='https://fbsifumiaxuxrivibhyt.supabase.co';
const PUBLIC_KEY='sb_publishable_2fVp2HCqpKZgUxq5OuU0OQ_erI21xlg';
module.exports = async function(req,res) {
 if(req.method!=='POST') return res.status(405).end();
 const token=(req.headers.authorization||'').replace(/^Bearer /,'');
 if(!token) return res.status(401).json({error:'Please sign in.'});
 try {
  const auth=await fetch(URL_BASE+'/auth/v1/user',{headers:{apikey:PUBLIC_KEY,Authorization:'Bearer '+token}});
  if(!auth.ok) return res.status(401).json({error:'Session expired. Please sign in again.'});
  const keys=[process.env.GEMINI_API_KEY_1,process.env.GEMINI_API_KEY_2,process.env.GEMINI_API_KEY_3].filter(Boolean);
  if(!keys.length && process.env.GEMINI_API_KEY) keys.push(process.env.GEMINI_API_KEY);
  if(!keys.length) return res.status(503).json({error:'AI is not configured yet. Add the API key on the server.'});
  const apiKey=keys[require('crypto').randomInt(keys.length)];
  const messages=req.body?.messages;
  if(!Array.isArray(messages)||messages.length<1||messages.length>50||messages.some(m=>!['user','assistant'].includes(m.role)||typeof m.content!=='string'||m.content.length>12000)) return res.status(400).json({error:'Invalid messages.'});
  const contents=messages.map(m=>({role:m.role==='assistant'?'model':'user',parts:[{text:m.content}]}));
  const r=await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:streamGenerateContent?alt=sse',{method:'POST',headers:{'content-type':'application/json','x-goog-api-key':apiKey},body:JSON.stringify({systemInstruction:{parts:[{text:'You are TraAi, a helpful AI assistant. Respond naturally in the user’s language. Be accurate and concise.'}]},contents})});
  if(!r.ok) return res.status(502).json({error:'AI service unavailable. Please try again.'});
  res.setHeader('Content-Type','text/event-stream; charset=utf-8'); res.setHeader('Cache-Control','no-cache, no-transform');
  const reader=r.body.getReader(); while(true){const {done,value}=await reader.read(); if(done) break; res.write(Buffer.from(value));} res.end();
 } catch(e){if(!res.headersSent) res.status(500).json({error:'Something went wrong. Please try again.'}); else res.end();}
};
