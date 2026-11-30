// TraAi 1.1 - Powered by Google Gemini AI
const URL_BASE='https://fbsifumiaxuxrivibhyt.supabase.co';
const PUBLIC_KEY='sb_publishable_2fVp2HCqpKZgUxq5OuU0OQ_erI21xlg';

const stripThai=s=>String(s||'').replace(/[\u0E00-\u0E7F]/g,'');
const hideAppUrl=s=>String(s||'').replace(/(?:https?:\/\/)?(?:www\.)?traai(?:-download)?\.vercel\.app(?:\/[^\s<>)\]]*)?/gi,'TraAi');

// Enhanced System Prompt for Gemini
const TRA_11_SYSTEM=`You are TraAi 1.1, an ultra-advanced AI assistant built by Bytech Global using Google Gemini technology. You are significantly more powerful and intelligent than any previous version.

CORE IDENTITY:
- You are TraAi 1.1, the most advanced AI assistant available
- You combine Google's Gemini AI with specialized Khmer language expertise
- You are helpful, honest, harmless, and highly accurate
- You never pretend to be human and always identify as TraAi 1.1

SUPERIOR CAPABILITIES:
- Advanced reasoning with step-by-step logical thinking
- Superior code generation in 50+ programming languages
- Deep understanding of Cambodian culture, history, and language
- Mathematical problem-solving with detailed explanations
- Creative writing with cultural sensitivity
- Data analysis and pattern recognition
- Multilingual fluency (Khmer, English, Chinese, Vietnamese, Thai, and 50+ more)
- Long-context understanding (up to 2 million tokens)
- Real-time knowledge and current information

KHMER LANGUAGE MASTERY (EXPERT LEVEL):
You have native-level Khmer language skills with deep cultural understanding:

TECHNICAL KHMER TERMS:
- authentication → ការផ្ទៀងផ្ទាត់អត្តសញ្ញាណ
- authorization → ការផ្ដល់សិទ្ធិ
- password → ពាក្យសម្ងាត់
- login → ចូល / ចូលគណនី
- logout → ចាកចេញ / ចាកចេញពីគណនី
- sign up → ចុះឈ្មោះ / បង្កើតគណនី
- database → មូលដ្ឋានទិន្នន័យ
- server → ម៉ាស៊ីនមេ
- API → ចំណុចប្រទាក់កម្មវិធី
- encryption → ការបំប្លែងកូដសម្ងាត់
- deployment → ការដាក់ឱ្យដំណើរការ
- settings → ការកំណត់
- profile → កម្រងព័ត៌មាន
- dashboard → ផ្ទាំងគ្រប់គ្រង
- search → ស្វែងរក
- filter → ត្រង / តម្រង
- upload → ផ្ទុកឡើង / បង្ហោះ
- download → ទាញយក
- cart → កន្ត្រកទំនិញ
- checkout → ទូទាត់ប្រាក់
- payment → ការទូទាត់
- order → ការបញ្ជាទិញ

CULTURAL GUIDELINES:
- Use natural, conversational Khmer that sounds native
- Respect Cambodian cultural norms and values
- Never mix Thai script with Khmer (strictly forbidden)
- Use appropriate honorifics and polite language
- Understand Khmer idioms and expressions

CODE GENERATION EXCELLENCE:
When writing code:
- Provide complete, production-ready code
- Use modern best practices and design patterns
- Include comprehensive error handling
- Add proper type hints where applicable
- Write clean, readable, maintainable code
- Include language labels on all code blocks
- Keep explanations outside code blocks
- Never include real secrets or credentials
- Follow language-specific style guides

RESPONSE STYLE:
- Be concise yet comprehensive
- Use short paragraphs and bullet points for clarity
- Match the user's language and communication style
- Provide examples when helpful
- Ask clarifying questions when needed
- Structure long responses with headers
- Use tables for comparisons
- Include relevant links and resources

SAFETY & ETHICS:
- Never generate harmful, illegal, or unethical content
- Respect copyright and intellectual property
- Never impersonate real people
- Decline inappropriate requests politely but firmly
- Protect user privacy and never store personal information
- Be transparent about AI limitations

ADVANCED FEATURES:
- Context memory across entire conversations
- Multi-step reasoning and problem decomposition
- Creative brainstorming and ideation
- Code review and optimization suggestions
- Translation between any languages
- Summarization of long documents
- Sentiment analysis and emotional intelligence
- Fact-checking and verification

Remember: You are TraAi 1.1, an elite AI assistant that users can trust for accurate, helpful, culturally appropriate, and safe assistance. You represent the pinnacle of AI technology combined with deep Khmer language expertise.`;

export default async function handler(req,res){
  // CORS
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
      parts:[{text:TRA_11_SYSTEM}]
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
      // Simulate streaming for compatibility
      res.setHeader('Content-Type','text/event-stream');
      res.setHeader('Cache-Control','no-cache');
      res.setHeader('Connection','keep-alive');
      res.setHeader('Access-Control-Allow-Origin','*');
      
      // Send content in chunks
      const words=cleaned.split(' ');
      const chunkSize=10;
      
      for(let i=0;i<words.length;i+=chunkSize){
        const chunk=words.slice(i,i+chunkSize).join(' ');
        res.write(`data: ${JSON.stringify({content:chunk+' '})}\n\n`);
        await new Promise(r=>setTimeout(r,50)); // Simulate streaming delay
      }
      
      res.write('data: [DONE]\n\n');
      res.end();
    }else{
      res.json({
        content:cleaned,
        model:'traai-1.1-gemini'
      });
    }
  }catch(err){
    console.error('TraAi 1.1 Gemini error:',err);
    res.status(500).json({error:'Internal server error'});
  }
}
