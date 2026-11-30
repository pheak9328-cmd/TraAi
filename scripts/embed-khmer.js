// Embed Khmer dictionaries and upload to Supabase
// Run: node scripts/embed-khmer.js

const fs = require('fs');
const path = require('path');

const SUPABASE_URL = 'https://fbsifumiaxuxrivibhyt.supabase.co';
const SUPABASE_KEY = 'YOUR_SUPABASE_SERVICE_KEY'; // Replace with service role key
const GEMINI_API_KEY = 'YOUR_GEMINI_API_KEY'; // Replace with your key

async function getEmbedding(text) {
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/text-embedding-004:embedContent?key=${GEMINI_API_KEY}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        content: { parts: [{ text }] },
        taskType: 'RETRIEVAL_DOCUMENT'
      })
    }
  );
  
  if (!res.ok) throw new Error('Embedding failed');
  const data = await res.json();
  return data.embedding?.values;
}

async function uploadToSupabase(content, category, source, embedding) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/khmer_knowledge`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${SUPABASE_KEY}`,
      Prefer: 'return=minimal'
    },
    body: JSON.stringify({
      content,
      category,
      source,
      embedding
    })
  });
  
  if (!res.ok) {
    const err = await res.text();
    console.error('Upload failed:', err);
  }
}

async function processFile(filePath, category) {
  console.log(`Processing ${path.basename(filePath)}...`);
  
  const content = fs.readFileSync(filePath, 'utf-8');
  
  // Split into chunks (max 1000 chars per chunk)
  const chunks = [];
  const lines = content.split('\n');
  let currentChunk = '';
  
  for (const line of lines) {
    if ((currentChunk + line).length > 1000) {
      if (currentChunk) chunks.push(currentChunk.trim());
      currentChunk = line;
    } else {
      currentChunk += '\n' + line;
    }
  }
  if (currentChunk) chunks.push(currentChunk.trim());
  
  console.log(`  Found ${chunks.length} chunks`);
  
  // Process each chunk
  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    if (!chunk || chunk.length < 10) continue;
    
    try {
      console.log(`  Embedding chunk ${i + 1}/${chunks.length}...`);
      const embedding = await getEmbedding(chunk);
      
      if (embedding) {
        await uploadToSupabase(chunk, category, path.basename(filePath), embedding);
        
        // Rate limit: 1 request per 100ms
        await new Promise(resolve => setTimeout(resolve, 100));
      }
    } catch (error) {
      console.error(`  Error processing chunk ${i + 1}:`, error.message);
    }
  }
}

async function main() {
  const dictDir = path.join(__dirname, '..', 'data', 'khmer-dictionaries');
  
  if (!fs.existsSync(dictDir)) {
    console.error('Khmer dictionaries directory not found');
    process.exit(1);
  }
  
  const files = fs.readdirSync(dictDir).filter(f => 
    f.endsWith('.json') || f.endsWith('.txt') || f.endsWith('.csv')
  );
  
  console.log(`Found ${files.length} files to process\n`);
  
  for (const file of files) {
    const filePath = path.join(dictDir, file);
    const category = file.includes('terminology') ? 'terminology' :
                     file.includes('dictionary') ? 'dictionary' :
                     file.includes('stopwords') ? 'stopwords' : 'general';
    
    await processFile(filePath, category);
    console.log('');
  }
  
  console.log('Done! All files processed.');
}

main().catch(console.error);
