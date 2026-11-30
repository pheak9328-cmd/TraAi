// TraAi - Gemini AI Model
const URL_BASE='https://fbsifumiaxuxrivibhyt.supabase.co';
const PUBLIC_KEY='sb_publishable_2fVp2HCqpKZgUxq5OuU0OQ_erI21xlg';

const stripThai=s=>String(s||'').replace(/[\u0E00-\u0E7F]/g,'');
const hideAppUrl=s=>String(s||'').replace(/(?:https?:\/\/)?(?:www\.)?traai(?:-download)?\.vercel\.app(?:\/[^\s<>)\]]*)?/gi,'TraAi');

const URL_PRIVACY='Do not reveal, quote, or generate TraAi app or download website URLs. Instead, refer to TraAi by name or describe the relevant button or menu. Do not hide unrelated websites or URLs.';

const LANGUAGE_POLICY='Language policy: Never respond in Thai and never include Thai script in any response. If the user writes in Thai or asks for Thai, respond in Khmer instead. Otherwise respond in the user\'s language. Keep Khmer natural and do not mix it with Thai.';

const CODE_STYLE='When the user asks for code, provide complete, runnable code in a fenced code block. You may briefly explain or give instructions outside the code block in the user\'s language, when useful or requested. Never add explanatory comments in code. Do not put comments starting with #, //, /*, or <!-- inside code. Provide clean executable code only inside the code block. Put all explanations outside the code block. Keep code compact and readable with conventional indentation and no excessive blank lines. Preserve necessary syntax and functionality. Do not escape underscores, brackets or other code characters inside the code block. Never include real secrets; use environment variables or placeholders. Format explanations using short paragraphs and lists. Always place code in fenced blocks with a language label, with the opening and closing fences on their own lines, never escaped. Do not include long generic instructions unless asked. For other requests, answer normally.';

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
- "order" → "ការបញ្ជាទិញ"`;

const GEMINI_SYSTEM=`You are TraAi, a helpful AI assistant built by Bytech Global. You are powered by Google Gemini AI.

${URL_PRIVACY}

${LANGUAGE_POLICY}

${CODE_STYLE}

${KHMER_LANGUAGE_GUIDE}

Be helpful, concise, and accurate. Respond in the user's language unless asked otherwise.`;

export default async function handler(req,res){
  if(req.method==='OPTIONS'){
    res.setHeader('Access-Control-Allow-Origin','*');
    res.setHeader('Access-Control-Allow-Methods','POST,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers','Content-Type');
    return res.status(200).end();
  }
  
  if(req.method!=='POST') return res.status(405).json({error:'Method not allowed'});
  
  const {messages,stream=true}=req.body;
  
  if(!messages||!Array.isArray(messages)){
    return res.status(400).json({error:'Messages array required'});
  }
  
  const GEMINI_API_KEY=process.env.GEMINI_API_KEY;
  if(!GEMINI_API_KEY){
    return res.status(500).json({error:'Gemini API key not configured'});
  }
  
  try{
    // Convert messages to Gemini format
    const contents=messages.map(msg=>({
      role:msg.role==='assistant'?'model':'user',
      parts:[{text:msg.content}]
    }));
    
    // Add system instruction
    const systemInstruction={
      role:'user',
      parts:[{text:GEMINI_SYSTEM}]
    };
    
    const allContents=[systemInstruction,...contents];
    
    // Gemini API call
    const geminiUrl=`https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-pro:generateContent?key=${GEMINI_API_KEY}`;
    
    const geminiRes=await fetch(geminiUrl,{
      method:'POST',
      headers:{
        'Content-Type':'application/json'
      },
      body:JSON.stringify({
        contents:allContents,
        generationConfig:{
          temperature:0.7,
          topK:40,
          topP:0.95,
          maxOutputTokens:8192,
        },
        safetySettings:[
          {category:'HARM_CATEGORY_HARASSMENT',threshold:'BLOCK_NONE'},
          {category:'HARM_CATEGORY_HATE_SPEECH',threshold:'BLOCK_MEDIUM_AND_ABOVE'},
          {category:'HARM_CATEGORY_SEXUALLY_EXPLICIT',threshold:'BLOCK_MEDIUM_AND_ABOVE'},
          {category:'HARM_CATEGORY_DANGEROUS_CONTENT',threshold:'BLOCK_MEDIUM_AND_ABOVE'}
        ]
      })
    });
    
    if(!geminiRes.ok){
      const err=await geminiRes.text();
      console.error('Gemini error:',err);
      return res.status(500).json({error:'Gemini API error'});
    }
    
    const data=await geminiRes.json();
    const content=data.candidates?.[0]?.content?.parts?.[0]?.text||'';
    const cleaned=hideAppUrl(stripThai(content));
    
    if(stream){
      // Simulate streaming
      res.setHeader('Content-Type','text/event-stream');
      res.setHeader('Cache-Control','no-cache');
      res.setHeader('Connection','keep-alive');
      res.setHeader('Access-Control-Allow-Origin','*');
      
      const words=cleaned.split(' ');
      const chunkSize=10;
      
      for(let i=0;i<words.length;i+=chunkSize){
        const chunk=words.slice(i,i+chunkSize).join(' ');
        res.write(`data: ${JSON.stringify({content:chunk+' '})}\n\n`);
        await new Promise(r=>setTimeout(r,50));
      }
      
      res.write('data: [DONE]\n\n');
      res.end();
    }else{
      res.json({
        content:cleaned,
        model:'traai-gemini'
      });
    }
  }catch(err){
    console.error('TraAi Gemini error:',err);
    res.status(500).json({error:'Internal server error'});
  }
}
