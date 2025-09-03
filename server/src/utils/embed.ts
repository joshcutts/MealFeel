import OpenAI from 'openai';
import dotenv from 'dotenv';
import { createTracedOpenAIClient } from './langfuse-wrapper';

dotenv.config();

export async function embedText(text: string, metadata?: { context?: string, userId?: string }): Promise<number[]> {
  const response = await createTracedOpenAIClient({
    generationName: "text-embedding",
    userId: metadata?.userId,
    metadata: {
      model: 'text-embedding-3-small',
      text_length: text.length,
      context: metadata?.context || 'semantic_search',
      ...metadata
    },
    tags: ["embedding", "retrieval", "semantic-search"]
  }).embeddings.create({
    model: 'text-embedding-3-small',
    input: text,
  });
  
  console.log(`📊 Generated embedding for text (${text.length} chars)`);
  return response.data[0].embedding;
}
