// Simple Khmer Knowledge Embedding (No API Keys Required!)
// Uses text-based storage instead of vectors
// Run: node scripts/embed-khmer-simple.js

const fs = require('fs');
const path = require('path');

const SUPABASE_URL = 'https://fbsifumiaxuxrivibhyt.supabase.co';
const SUPABASE_KEY = 'sb_publishable_2fVp2HCqpKZgUxq5OuU0OQ_erI21xlg'; // Public anon key

async function uploadToSupabase(content, category, source) {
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
      embedding: null // No vector embedding for simple version
    })
  });
  
  if (!res.ok) {
    const err = await res.text();
    console.error('Upload failed:', err);
    return false;
  }
  return true;
}

async function processFile(filePath, category) {
  console.log(`Processing ${path.basename(filePath)}...`);
  
  const content = fs.readFileSync(filePath, 'utf-8');
  
  // Split into chunks (max 2000 chars per chunk for better search)
  const chunks = [];
  const lines = content.split('\n');
  let currentChunk = '';
  
  for (const line of lines) {
    if ((currentChunk + line).length > 2000) {
      if (currentChunk) chunks.push(currentChunk.trim());
      currentChunk = line;
    } else {
      currentChunk += '\n' + line;
    }
  }
  if (currentChunk) chunks.push(currentChunk.trim());
  
  console.log(`  Found ${chunks.length} chunks`);
  
  let successCount = 0;
  let failCount = 0;
  
  // Process each chunk
  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    if (!chunk || chunk.length < 10) continue;
    
    try {
      const success = await uploadToSupabase(chunk, category, path.basename(filePath));
      
      if (success) {
        successCount++;
        process.stdout.write(`\r  Uploaded ${successCount}/${chunks.length} chunks...`);
      } else {
        failCount++;
      }
      
      // Rate limit: 1 request per 50ms
      await new Promise(resolve => setTimeout(resolve, 50));
    } catch (error) {
      console.error(`\n  Error processing chunk ${i + 1}:`, error.message);
      failCount++;
    }
  }
  
  console.log(`\n  ✓ ${successCount} uploaded, ${failCount} failed\n`);
  return successCount;
}

async function main() {
  const dictDir = path.join(__dirname, '..', 'data', 'khmer-dictionaries');
  
  if (!fs.existsSync(dictDir)) {
    console.error('❌ Khmer dictionaries directory not found');
    console.error('   Expected path:', dictDir);
    process.exit(1);
  }
  
  const files = fs.readdirSync(dictDir).filter(f => 
    f.endsWith('.json') || f.endsWith('.txt') || f.endsWith('.csv')
  );
  
  console.log(`\n📚 Found ${files.length} files to process\n`);
  console.log('Starting upload to Supabase...\n');
  
  let totalUploaded = 0;
  
  for (const file of files) {
    const filePath = path.join(dictDir, file);
    const category = file.includes('terminology') ? 'terminology' :
                     file.includes('dictionary') ? 'dictionary' :
                     file.includes('stopwords') ? 'stopwords' :
                     file.includes('spellcheck') ? 'spellcheck' : 'general';
    
    const uploaded = await processFile(filePath, category);
    totalUploaded += uploaded;
  }
  
  console.log('\n' + '='.repeat(50));
  console.log(`✅ Done! Total uploaded: ${totalUploaded} chunks`);
  console.log('='.repeat(50));
  console.log('\nYour Khmer knowledge base is now ready!');
  console.log('Test search: POST /api/search-simple');
}

main().catch(error => {
  console.error('Fatal error:', error);
  process.exit(1);
});
