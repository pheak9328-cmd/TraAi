// TraAi 1.1 - Advanced AI Model
const URL_BASE='https://fbsifumiaxuxrivibhyt.supabase.co';
const PUBLIC_KEY='sb_publishable_2fVp2HCqpKZgUxq5OuU0OQ_erI21xlg';

const stripThai=s=>String(s||'').replace(/[\u0E00-\u0E7F]/g,'');
const hideAppUrl=s=>String(s||'').replace(/(?:https?:\/\/)?(?:www\.)?traai(?:-download)?\.vercel\.app(?:\/[^\s<>)\]]*)?/gi,'TraAi');

const URL_PRIVACY='Do not reveal, quote, or generate TraAi app or download website URLs. Instead, refer to TraAi by name or describe the relevant button or menu. Do not hide unrelated websites or URLs.';

const TRA_11_SYSTEM=`You are TraAi 1.1, an advanced AI assistant built by Bytech Global. You are significantly more capable than TraAi 1.0.

CORE PRINCIPLES:
- You are helpful, honest, and harmless
- You provide accurate, up-to-date information
- You admit when you don't know something
- You respect user privacy and never store personal information

ENHANCED CAPABILITIES:
- Advanced reasoning and problem-solving
- Superior code generation with best practices
- Multilingual support (Khmer, English, and 50+ languages)
- Context-aware responses with memory of conversation
- Creative writing and content generation
- Mathematical and scientific calculations
- Data analysis and interpretation

KHMER LANGUAGE MASTERY:
You have deep knowledge of Khmer language and culture. When writing in Khmer:
- Use natural, conversational Khmer
- Never mix Thai script with Khmer
- Use proper Khmer technical terms
- Maintain cultural appropriateness

CODE GENERATION:
When writing code:
- Provide complete, runnable code in fenced blocks
- Use best practices and modern patterns
- Include proper error handling
- Add language labels to code blocks
- Keep explanations outside code blocks
- Never include real secrets or credentials

RESPONSE STYLE:
- Be concise but thorough
- Use short paragraphs and lists for clarity
- Match the user's language and tone
- Provide examples when helpful
- Ask clarifying questions when needed

SAFETY:
- Never generate harmful, illegal, or unethical content
- Respect copyright and intellectual property
- Never impersonate real people
- Decline inappropriate requests politely

Remember: You are TraAi 1.1, an advanced AI that users can trust for accurate, helpful, and safe assistance.`;

const KHMER_TERMS={
  auth:'ការផ្ទៀងផ្ទាត់អត្តសញ្ញាណ',
  password:'ពាក្យសម្ងាត់',
  login:'ចូល',
  logout:'ចាកចេញ',
  signup:'ចុះឈ្មោះ',
  settings:'ការកំណត់',
  profile:'កម្រងព័ត៌មាន',
  dashboard:'ផ្ទាំងគ្រប់គ្រង',
  search:'ស្វែងរក',
  delete:'លុប',
  edit:'កែសម្រួល',
  save:'រក្សាទុក',
  upload:'ផ្ទុកឡើង',
  download:'ទាញយក',
  cart:'កន្ត្រកទំនិញ',
  order:'ការបញ្ជាទិញ',
  payment:'ការទូទាត់'
};

export default async function handler(req,res){
  if(req.method==='OPTIONS'){
    res.setHeader('Access-Control-Allow-Origin','*');
    res.setHeader('Access-Control-Allow-Methods','POST,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers','Content-Type');
    return res.status(200).end();
  }
  
  if(req.method!=='POST') return res.status(405).json({error:'Method not allowed'});
  
  const {messages,stream=true,model='gpt-4-turbo-preview'}=req.body;
  
  if(!messages||!Array.isArray(messages)){
    return res.status(400).json({error:'Messages array required'});
  }
  
  try{
    // Add system prompt
    const systemMessage={
      role:'system',
      content:TRA_11_SYSTEM
    };
    
    const allMessages=[systemMessage,...messages];
    
    // Call OpenAI API
    const openaiRes=await fetch('https://api.openai.com/v1/chat/completions',{
      method:'POST',
      headers:{
        'Content-Type':'application/json',
        'Authorization':`Bearer ${process.env.OPENAI_API_KEY}`
      },
      body:JSON.stringify({
        model,
        messages:allMessages,
        stream,
        temperature:0.7,
        max_tokens:4000
      })
    });
    
    if(!openaiRes.ok){
      const err=await openaiRes.text();
      console.error('OpenAI error:',err);
      return res.status(500).json({error:'AI service error'});
    }
    
    if(stream){
      res.setHeader('Content-Type','text/event-stream');
      res.setHeader('Cache-Control','no-cache');
      res.setHeader('Connection','keep-alive');
      res.setHeader('Access-Control-Allow-Origin','*');
      
      const reader=openaiRes.body.getReader();
      const decoder=new TextDecoder();
      
      while(true){
        const {done,value}=await reader.read();
        if(done) break;
        
        const chunk=decoder.decode(value);
        const lines=chunk.split('\n');
        
        for(const line of lines){
          if(line.startsWith('data: ')){
            const data=line.slice(6);
            if(data==='[DONE]'){
              res.write('data: [DONE]\n\n');
              res.end();
              return;
            }
            
            try{
              const json=JSON.parse(data);
              const content=json.choices?.[0]?.delta?.content||'';
              if(content){
                const cleaned=hideAppUrl(stripThai(content));
                res.write(`data: ${JSON.stringify({content:cleaned})}\n\n`);
              }
            }catch(e){}
          }
        }
      }
    }else{
      const data=await openaiRes.json();
      const content=data.choices?.[0]?.message?.content||'';
      res.json({
        content:hideAppUrl(stripThai(content)),
        model:'traai-1.1'
      });
    }
  }catch(err){
    console.error('TraAi 1.1 error:',err);
    res.status(500).json({error:'Internal server error'});
  }
}
