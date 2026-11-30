-- TraAi RAG System - Vector Database Setup
-- Run this in Supabase SQL Editor

-- Enable pgvector extension
CREATE EXTENSION IF NOT EXISTS vector;

-- Create Khmer knowledge table
CREATE TABLE IF NOT EXISTS khmer_knowledge (
  id BIGSERIAL PRIMARY KEY,
  content TEXT NOT NULL,
  category TEXT,
  source TEXT,
  embedding VECTOR(768),
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);

-- Create index for fast similarity search
CREATE INDEX IF NOT EXISTS khmer_knowledge_embedding_idx 
ON khmer_knowledge 
USING ivfflat (embedding vector_cosine_ops)
WITH (lists = 100);

-- Create search function
CREATE OR REPLACE FUNCTION search_khmer_knowledge(
  query_embedding VECTOR(768),
  match_threshold FLOAT DEFAULT 0.7,
  match_count INT DEFAULT 5
)
RETURNS TABLE (
  id BIGINT,
  content TEXT,
  category TEXT,
  source TEXT,
  similarity FLOAT
)
LANGUAGE plpgsql
AS $$
BEGIN
  RETURN QUERY
  SELECT 
    k.id,
    k.content,
    k.category,
    k.source,
    1 - (k.embedding <=> query_embedding) AS similarity
  FROM khmer_knowledge k
  WHERE 1 - (k.embedding <=> query_embedding) > match_threshold
  ORDER BY k.embedding <=> query_embedding
  LIMIT match_count;
END;
$$;

-- Create conversation memory table
CREATE TABLE IF NOT EXISTS conversation_memory (
  id BIGSERIAL PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  conversation_id TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  content TEXT NOT NULL,
  created_at TIMESTAMP DEFAULT NOW()
);

-- Create index for fast retrieval
CREATE INDEX IF NOT EXISTS conversation_memory_user_idx 
ON conversation_memory(user_id, conversation_id, created_at DESC);

-- Enable RLS
ALTER TABLE khmer_knowledge ENABLE ROW LEVEL SECURITY;
ALTER TABLE conversation_memory ENABLE ROW LEVEL SECURITY;

-- RLS policies for khmer_knowledge (public read)
CREATE POLICY "Public read access to khmer_knowledge"
ON khmer_knowledge FOR SELECT
USING (true);

-- RLS policies for conversation_memory (user can only see own)
CREATE POLICY "Users can view own conversations"
ON conversation_memory FOR SELECT
USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own conversations"
ON conversation_memory FOR INSERT
WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can delete own conversations"
ON conversation_memory FOR DELETE
USING (auth.uid() = user_id);

-- Create updated_at trigger
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER update_khmer_knowledge_updated_at
BEFORE UPDATE ON khmer_knowledge
FOR EACH ROW
EXECUTE FUNCTION update_updated_at_column();
