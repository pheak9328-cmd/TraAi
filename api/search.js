// RAG Search API - Search Khmer knowledge base
const URL_BASE='https://fbsifumiaxuxrivibhyt.supabase.co';
const PUBLIC_KEY='sb_publishable_2fVp2HCqpKZgUxq5OuU0OQ_erI21xlg';

module.exports = async function(req, res) {
  if (req.method !== 'POST') return res.status(405).end();
  
  try {
    const { query, limit = 5 } = req.body;
    
    if (!query || typeof query !== 'string' || query.length > 1000) {
      return res.status(400).json({ error: 'Invalid query' });
    }
    
    // Get embedding for query
    const GEMINI_API_KEY = process.env.GEMINI_API_KEY || process.env.GEMINI_API_KEY_1;
    if (!GEMINI_API_KEY) {
      return res.status(503).json({ error: 'Search not configured' });
    }
    
    // Generate embedding using Gemini
    const embedRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/text-embedding-004:embedContent?key=${GEMINI_API_KEY}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: { parts: [{ text: query }] },
          taskType: 'RETRIEVAL_QUERY'
        })
      }
    );
    
    if (!embedRes.ok) {
      return res.status(502).json({ error: 'Embedding service unavailable' });
    }
    
    const embedData = await embedRes.json();
    const queryEmbedding = embedData.embedding?.values;
    
    if (!queryEmbedding) {
      return res.status(500).json({ error: 'Failed to generate embedding' });
    }
    
    // Search vector database
    const searchRes = await fetch(URL_BASE + '/rest/v1/rpc/search_khmer_knowledge', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: PUBLIC_KEY,
        Authorization: 'Bearer ' + PUBLIC_KEY
      },
      body: JSON.stringify({
        query_embedding: queryEmbedding,
        match_threshold: 0.7,
        match_count: limit
      })
    });
    
    if (!searchRes.ok) {
      // Return empty results if table doesn't exist yet
      return res.json({ results: [], query });
    }
    
    const results = await searchRes.json();
    
    res.json({
      results,
      query,
      count: results.length
    });
    
  } catch (error) {
    console.error('Search error:', error);
    res.status(500).json({ error: 'Search failed' });
  }
};
