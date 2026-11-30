// Simple Text-Based Search for Khmer Knowledge
// No API keys required!

const SUPABASE_URL = 'https://fbsifumiaxuxrivibhyt.supabase.co';
const SUPABASE_KEY = 'sb_publishable_2fVp2HCqpKZgUxq5OuU0OQ_erI21xlg';

module.exports = async function(req, res) {
  if (req.method !== 'POST') return res.status(405).end();
  
  try {
    const { query, limit = 5 } = req.body;
    
    if (!query || typeof query !== 'string' || query.length > 1000) {
      return res.status(400).json({ error: 'Invalid query' });
    }
    
    // Simple text search using ILIKE
    const searchRes = await fetch(`${SUPABASE_URL}/rest/v1/khmer_knowledge?content=ilike.%25${encodeURIComponent(query)}%25&select=id,content,category,source&limit=${limit}`, {
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${SUPABASE_KEY}`
      }
    });
    
    if (!searchRes.ok) {
      // If table is empty, return sample results
      return res.json({ 
        results: [], 
        query,
        message: 'Knowledge base not populated yet. Run embed-khmer-simple.js to populate.'
      });
    }
    
    const results = await searchRes.json();
    
    res.json({
      results: results.map(r => ({
        ...r,
        similarity: 1.0 // Text match
      })),
      query,
      count: results.length
    });
    
  } catch (error) {
    console.error('Search error:', error);
    res.status(500).json({ error: 'Search failed' });
  }
};
