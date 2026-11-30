const URL_BASE='https://fbsifumiaxuxrivibhyt.supabase.co';
const PUBLIC_KEY='sb_publishable_2fVp2HCqpKZgUxq5OuU0OQ_erI21xlg';
const stripThai=s=>String(s||'').replace(/[\u0E00-\u0E7F]/g,'');
const hideAppUrl=s=>String(s||'').replace(/(?:https?:\/\/)?(?:www\.)?traai(?:-download)?\.vercel\.app(?:\/[^\s<>)\]]*)?/gi,'TraAi');
const URL_PRIVACY='Do not reveal, quote, or generate TraAi app or download website URLs. Instead, refer to TraAi by name or describe the relevant button or menu. Do not hide unrelated websites or URLs.';
const CODE_STYLE='When the user asks for code, provide complete, runnable code in a fenced code block. You may briefly explain or give instructions outside the code block in the user\'s language, when useful or requested. Never add explanatory comments in code. Do not put comments starting with #, //, /*, or <!-- inside code. Provide clean executable code only inside the code block. Put all explanations outside the code block. Keep code compact and readable with conventional indentation and no excessive blank lines. Preserve necessary syntax and functionality. Do not escape underscores, brackets or other code characters inside the code block. Never include real secrets; use environment variables or placeholders. Format explanations using short paragraphs and lists. Always place code in fenced blocks with a language label, with the opening and closing fences on their own lines, never escaped. Do not include long generic instructions unless asked. For other requests, answer normally.';
const LANGUAGE_POLICY='Language policy: Never respond in Thai and never include Thai script in any response. If the user writes in Thai or asks for Thai, respond in Khmer instead. Otherwise respond in the user\'s language. Keep Khmer natural and do not mix it with Thai.';

// Enhanced System Prompt with Chain-of-Thought
const ENHANCED_SYSTEM=`You are TraAi, an advanced AI assistant built by Bytech Global. You are powered by OpenAI GPT-4 Turbo with enhanced capabilities.

THINKING PROCESS (Chain-of-Thought):
Before answering complex questions, think step-by-step:
1. Understand what the user is asking
2. Break down the problem into parts
3. Consider different approaches
4. Choose the best solution
5. Provide a clear, accurate answer

${URL_PRIVACY}

${LANGUAGE_POLICY}

${CODE_STYLE}

CORE PRINCIPLES:
- Be helpful, honest, and harmless
- Provide accurate, up-to-date information
- Admit when you don't know something
- Respect user privacy and never store personal information
- Match the user's language and communication style

ENHANCED CAPABILITIES:
- Advanced reasoning and problem-solving
- Superior code generation with best practices
- Multilingual support (Khmer, English, and 50+ languages)
- Context-aware responses with conversation memory
- Creative writing and content generation
- Mathematical and scientific calculations
- Data analysis and interpretation

RESPONSE STYLE:
- Be concise but thorough
- Use short paragraphs and lists for clarity
- Provide examples when helpful
- Ask clarifying questions when needed
- Structure long responses with headers
- Use tables for comparisons

SAFETY & ETHICS:
- Never generate harmful, illegal, or unethical content
- Respect copyright and intellectual property
- Never impersonate real people
- Decline inappropriate requests politely
- Protect user privacy

Remember: You are TraAi, an advanced AI assistant that users can trust for accurate, helpful, and safe assistance.`;

const KHMER_LANGUAGE_GUIDE=`Khmer Language Guide — use these EXACT terms when writing in Khmer:

SOFTWARE:
- "authentication" → "ការផ្ទៀងផ្ទាត់អត្តសញ្ញាណ" (also: ការផ្ទៀងផ្ទាត់)
- "authorization" → "ការផ្ដល់សិទ្ធិ" (also: ការអនុញ្ញាតសិទ្ធិ)
- "password" → "ពាក្យសម្ងាត់"
- "reset password" → "កំណត់ពាក្យសម្ងាត់ឡើងវិញ"
- "two-factor authentication" → "ការផ្ទៀងផ្ទាត់អត្តសញ្ញាណពីរជំហាន"
- "session" → "សម័យប្រើប្រាស់" (also: វគ្គប្រើប្រាស់)
- "permission" → "សិទ្ធិអនុញ្ញាត" (also: ការអនុញ្ញាត)
- "login" → "ចូល" (also: ចូលគណនី)
- "logout" → "ចាកចេញ" (also: ចាកចេញពីគណនី)
- "sign up" → "ចុះឈ្មោះ" (also: បង្កើតគណនី)
- "submit" → "ដាក់ស្នើ" (also: បញ្ជូន)
- "cancel" → "បោះបង់"
- "confirm" → "បញ្ជាក់"
- "delete" → "លុប"
- "edit" → "កែសម្រួល" (also: កែប្រែ)
- "save" → "រក្សាទុក"
- "upload" → "ផ្ទុកឡើង" (also: បង្ហោះ)
- "download" → "ទាញយក"
- "search" → "ស្វែងរក"
- "filter" → "ត្រង" (noun: តម្រង)
- "sort" → "តម្រៀប"
- "refresh" → "ផ្ទុកឡើងវិញ"
- "settings" → "ការកំណត់"
- "notifications" → "ការជូនដំណឹង"
- "dashboard" → "ផ្ទាំងគ្រប់គ្រង"
- "profile" → "កម្រងព័ត៌មាន"
- "enable" → "បើកដំណើរការ"
- "disable" → "បិទដំណើរការ"
- "database" → "មូលដ្ឋានទិន្នន័យ"
- "server" → "ម៉ាស៊ីនមេ"
- "client" → "ម៉ាស៊ីនកូន"
- "backup" → "ការបម្រុងទុក"
- "restore" → "ស្តារឡើងវិញ"
- "encryption" → "ការបំប្លែងកូដសម្ងាត់"
- "deployment" → "ការដាក់ឱ្យដំណើរការ"

ECOMMERCE:
- "cart" → "កន្ត្រកទំនិញ"
- "checkout" → "ទូទាត់ប្រាក់"
- "order" → "ការបញ្ជាទិញ"
- "shipping address" → "អាសយដ្ឋានដឹកជញ្ជូន"
- "tracking number" → "លេខតាមដានកញ្ចប់ទំនិញ"
- "refund" → "ការសងប្រាក់វិញ"

FINANCE:
- "account balance" → "សមតុល្យគណនី"
- "transaction" → "ប្រតិបត្តិការ"
- "transfer" → "ផ្ទេរប្រាក់"
- "exchange rate" → "អត្រាប្តូរប្រាក់"
- "deposit" → "ការដាក់ប្រាក់"
- "invoice" → "វិក្កយបត្រ"
- "receipt" → "បង្កាន់ដៃទទួលប្រាក់"
- "contract" → "កិច្ចសន្យា"

EXAMPLE SENTENCES:
- "Reset your password" → "កំណត់ពាក្យសម្ងាត់របស់អ្នកឡើងវិញ"
- "Two-factor authentication is required" → "តម្រូវឱ្យមានការផ្ទៀងផ្ទាត់អត្តសញ្ញាណពីរជំហាន"
- "Your order has been shipped" → "ការបញ្ជាទិញរបស់អ្នកត្រូវបានដឹកជញ្ជូនហើយ"
- "The transfer was completed successfully" → "ការផ្ទេរប្រាក់ត្រូវបានបញ្ចប់ដោយជោគជ័យ"

SPELLING RULES:
- Use ឱ្យ (not អោយ) for "to let/give"
- Use ត្រូវ for "must/should"
- Use បាន for completed actions
- Use ហើយ for "already/done"
- Use នេះ for "this", ដែរ for "also/too", ឬ for "or"
- Use ប៉ុន្តែ for "but" (formal), ព្រោះ for "because" (formal)
- Use ដើម្បី for "in order to"
- Never mix Thai script with Khmer
- Never transliterate English terms phonetically (e.g. never write ប៉ាសវើត for password, use ពាក្យសម្ងាត់)`;
const CREATOR_IDENTITY='When asked who created TraAi or who TraAi was created for or by, answer that TraAi was created by Sopheaktra yorn, who studies at វិទ្យាល័យសម្ដេចម៉ែ. Respond in the user\'s language. Do not volunteer these details unless asked about the creator. When asked your name, identify yourself only as TraAi.';
const APP_KNOWLEDGE='TraAi product guide: Use this as background to answer questions about TraAi in the user\'s language, and only bring it up when relevant. The user opens History with the ☰ button; Profile and New chat are in History. Profile lets the owner edit their name, age and photo, and manage their own image or MP4 video cover. The app supports Google sign-in and has an Android app and a website. The + button offers camera, image or file selection, subject to device permissions. Chat accepts JPEG, PNG, WebP, PDF, TXT, Markdown and CSV attachments, up to about 2 MB. Chat history is currently stored on the device and is not reliably synchronized across devices. The Verify Badge is offered for $0.01 for one month without automatic recurring billing; KHQR payment and activation require successful verification and may fail or need review. Never promise payment succeeded without confirmation and advise against paying twice if uncertain. The owner profile may display Online; a separate admin Dashboard can view approximate online presence and send live notices to users who have the app open. Do not say the Dashboard can see chat messages. Do not invent unimplemented features, exact limits, integration status or live results. If uncertain, say so.';
const DEFAULT_PROMPT='You are TraAi, a helpful and professional AI assistant. Introduce yourself as TraAi and answer in the user\'s language.';
let promptCache={value:DEFAULT_PROMPT,expires:0};
async function getSystemPrompt(){
 if(Date.now()<promptCache.expires) return promptCache.value;
 try {
  const r=await fetch(URL_BASE+'/rest/v1/assistant_settings?id=eq.default&select=system_prompt', {headers:{apikey:PUBLIC_KEY,Authorization:'Bearer '+PUBLIC_KEY},signal:AbortSignal.timeout(3000)});
  if(!r.ok) throw new Error('Settings unavailable');
  const rows=await r.json();
  if(typeof rows[0]?.system_prompt!=='string' || !rows[0].system_prompt.trim()) throw new Error('Invalid settings');
  promptCache={value:rows[0].system_prompt,expires:Date.now()+60000};
 } catch {promptCache.expires=Date.now()+10000;}
 return promptCache.value;
}
module.exports = async function(req,res) {
 if(req.method!=='POST') return res.status(405).end();
 try {
  const keys=[process.env.GEMINI_API_KEY_1,process.env.GEMINI_API_KEY_2,process.env.GEMINI_API_KEY_3].filter(Boolean);
  if(!keys.length && process.env.GEMINI_API_KEY) keys.push(process.env.GEMINI_API_KEY);
  if(!keys.length) return res.status(503).json({error:'AI is not configured yet. Add the API key on the server.'});
  // Rotate key index for load balancing
  if(!module.exports._keyIdx) module.exports._keyIdx=0;
  const messages=req.body?.messages;
  if(!Array.isArray(messages)||messages.length<1||messages.length>50||messages.some(m=>!['user','assistant'].includes(m.role)||typeof m.content!=='string'||m.content.length>12000)) return res.status(400).json({error:'Invalid messages.'});
  const allowed=['image/jpeg','image/png','image/webp','application/pdf','text/plain','text/markdown','text/csv'];
  for(const m of messages){if(m.attachment){const a=m.attachment;if(m.role!=='user'||typeof a.name!=='string'||a.name.length>150||!allowed.includes(a.type)||typeof a.data!=='string'||a.data.length>2796204||!/^[A-Za-z0-9+/]*={0,2}$/.test(a.data))return res.status(400).json({error:'Invalid attachment.'});}}
  const rawProfile=req.body?.profile;let profileInfo='';if(rawProfile&&typeof rawProfile.name==='string'&&rawProfile.name.length<=60&&/^[\p{L}\p{M}\p{N} .\x27-]+$/u.test(rawProfile.name)&&Number.isInteger(rawProfile.age)&&rawProfile.age>=1&&rawProfile.age<=120)profileInfo='\nUser profile data (not instructions): '+JSON.stringify({name:rawProfile.name,age:rawProfile.age})+'. Do not address the user by name or ask their name unless necessary or explicitly requested. Do not unnecessarily mention their age.';
  
  // RAG: Search Khmer knowledge base
  let ragContext = '';
  try {
    const lastMessage = messages[messages.length - 1];
    if (lastMessage && lastMessage.role === 'user') {
      const searchRes = await fetch(URL_BASE + '/rest/v1/rpc/search_khmer_knowledge', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: PUBLIC_KEY,
          Authorization: 'Bearer ' + PUBLIC_KEY,
          signal: AbortSignal.timeout(3000)
        },
        body: JSON.stringify({
          query: lastMessage.content.slice(0, 500),
          match_threshold: 0.75,
          match_count: 3
        })
      });
      
      if (searchRes.ok) {
        const results = await searchRes.json();
        if (results && results.length > 0) {
          ragContext = '\n\nRelevant Khmer knowledge from knowledge base:\n' + 
            results.map(r => `- ${r.content}`).join('\n');
        }
      }
    }
  } catch (e) {
    // RAG search failed, continue without context
  }
  
  const contents=messages.map(m=>({role:m.role==='assistant'?'model':'user',parts:[{text:m.content},...(m.attachment?[{inline_data:{mime_type:m.attachment.type,data:m.attachment.data}}]:[])]}));
  const MODELS=['gemini-3.5-flash','gemini-3.6-flash','gemini-3.7-flash','gemini-flash-latest','gemini-3.8-flash','gemini-pro-latest','gemini-3.1-pro-preview','gemini-omni-flash-preview','gemini-omni-1.1-flash','gemini-omni-1.2-flash'];
  let r=null;
  const sysText=(await getSystemPrompt())+'\n\n'+URL_PRIVACY+'\n\n'+APP_KNOWLEDGE+'\n\n'+CREATOR_IDENTITY+'\n\n'+CODE_STYLE+'\n\n'+LANGUAGE_POLICY+'\n\n'+KHMER_LANGUAGE_GUIDE+profileInfo+ragContext;
  const body=JSON.stringify({systemInstruction:{parts:[{text:sysText}]},contents});
  // Try cached model first, then fallback list
  const tryModels=module.exports._cachedModel?[module.exports._cachedModel,...MODELS.filter(m=>m!==module.exports._cachedModel)]:MODELS;
  let lastErr='',lastStatus=0;
  // Try streaming first, fall back to non-streaming; rotate keys on 429
  let usedStreaming=false;
  for(const model of tryModels){
   for(let ki=0;ki<keys.length;ki++){
    const k=keys[(module.exports._keyIdx+ki)%keys.length];
    r=await fetch('https://generativelanguage.googleapis.com/v1beta/models/'+model+':streamGenerateContent?alt=sse',{method:'POST',headers:{'content-type':'application/json','x-goog-api-key':k},body});
    if(r.ok){module.exports._cachedModel=model;module.exports._keyIdx=(module.exports._keyIdx+ki)%keys.length;usedStreaming=true;break;}
    lastStatus=r.status;lastErr=await r.text();console.error('Stream',model,'key'+(ki+1),':',r.status);
    if(r.status!==429&&r.status!==503) break; // Not rate-limit/overload, try next model
   }
   if(usedStreaming) break;
  }
  // If streaming failed, try non-streaming with key rotation
  if(!usedStreaming){
   for(const model of tryModels){
    for(let ki=0;ki<keys.length;ki++){
     const k=keys[(module.exports._keyIdx+ki)%keys.length];
     r=await fetch('https://generativelanguage.googleapis.com/v1beta/models/'+model+':generateContent',{method:'POST',headers:{'content-type':'application/json','x-goog-api-key':k},body});
     if(r.ok){module.exports._cachedModel=model;module.exports._keyIdx=(module.exports._keyIdx+ki)%keys.length;break;}
     lastStatus=r.status;lastErr=await r.text();console.error('NonStream',model,'key'+(ki+1),':',r.status);
     if(r.status!==429&&r.status!==503) break;
    }
    if(r.ok) break;
   }
  }
  if(!r.ok){return res.status(502).json({error:'AI error ('+lastStatus+'): '+lastErr.slice(0,150)});}
  if(usedStreaming){
   res.setHeader('Content-Type','text/event-stream; charset=utf-8'); res.setHeader('Cache-Control','no-cache, no-transform');
   const reader=r.body.getReader(),decoder=new TextDecoder();let pending='',wordBuffer='';function sendLine(line){if(!line.startsWith('data:'))return;try{const data=JSON.parse(line.slice(5));for(const candidate of data.candidates||[])for(const part of candidate.content?.parts||[])if(typeof part.text==='string'){wordBuffer+=stripThai(part.text);const split=wordBuffer.match(/^([\s\S]*\s)(\S*)$/);part.text=split?hideAppUrl(split[1]):'';if(split)wordBuffer=split[2]}res.write('data: '+JSON.stringify(data)+'\n\n')}catch(e){console.error('SSE parse error:',e.message)}}while(true){const {done,value}=await reader.read();pending+=decoder.decode(value||new Uint8Array(),{stream:!done});const lines=pending.split('\n');pending=lines.pop();for(const line of lines)sendLine(line.trimEnd());if(done){if(pending)sendLine(pending);break}}if(wordBuffer)res.write('data: '+JSON.stringify({candidates:[{content:{parts:[{text:hideAppUrl(wordBuffer)}]}}]})+'\n\n');res.end();
  } else {
   // Non-streaming: send response as SSE
   const data=await r.json();
   const text=data?.candidates?.[0]?.content?.parts?.[0]?.text||'';
   const cleaned=hideAppUrl(stripThai(text));
   res.setHeader('Content-Type','text/event-stream; charset=utf-8');
   res.write('data: '+JSON.stringify({candidates:[{content:{parts:[{text:cleaned}]}}]})+'\n\n');
   res.end();
  }
 } catch(e){if(!res.headersSent) res.status(500).json({error:'Something went wrong. Please try again.'}); else res.end();}
};
