import OpenAI from 'openai';
import { observeOpenAI } from 'langfuse';
import dotenv from 'dotenv';

dotenv.config();

// Check if Langfuse credentials are available
const hasLangfuseCredentials = !!(
  process.env.LANGFUSE_PUBLIC_KEY && 
  process.env.LANGFUSE_SECRET_KEY
);

console.log('🔧 Langfuse credentials check:', {
  hasPublicKey: !!process.env.LANGFUSE_PUBLIC_KEY,
  hasSecretKey: !!process.env.LANGFUSE_SECRET_KEY,
  hasCredentials: hasLangfuseCredentials,
  baseUrl: process.env.LANGFUSE_BASEURL || 'not set'
});

export interface LangfuseConfig {
  generationName?: string;
  userId?: string;
  sessionId?: string;
  metadata?: Record<string, any>;
  tags?: string[];
}

/**
 * Creates an OpenAI client with optional Langfuse tracing
 * Falls back to regular OpenAI client if Langfuse credentials are not configured
 */
export function createTracedOpenAIClient(config?: LangfuseConfig): OpenAI {
  const baseClient = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  
  if (!hasLangfuseCredentials) {
    console.log('🔧 Langfuse credentials not configured, using OpenAI without tracing');
    return baseClient;
  }

  try {
    console.log('🔍 Creating Langfuse-traced OpenAI client with config:', {
      generationName: config?.generationName,
      userId: config?.userId,
      sessionId: config?.sessionId,
      hasMetadata: !!config?.metadata,
      tags: config?.tags
    });
    const tracedClient = observeOpenAI(baseClient, config);
    console.log('✅ Successfully created Langfuse-traced OpenAI client');
    return tracedClient;
  } catch (error) {
    console.warn('⚠️ Failed to initialize Langfuse tracing, falling back to OpenAI without tracing:', error);
    return baseClient;
  }
}

/**
 * Safely flushes Langfuse events if tracing is enabled
 */
export async function safeFlushLangfuse(client: any): Promise<void> {
  if (!hasLangfuseCredentials) {
    console.log('🔧 Skipping Langfuse flush - credentials not configured');
    return; // No-op if Langfuse is not configured
  }

  try {
    if (client.flushAsync && typeof client.flushAsync === 'function') {
      console.log('🚀 Flushing Langfuse events...');
      await client.flushAsync();
      console.log('✅ Langfuse events flushed successfully');
    } else {
      console.log('⚠️ Client does not have flushAsync method - might not be Langfuse-traced');
    }
  } catch (error) {
    console.warn('⚠️ Failed to flush Langfuse events:', error);
  }
}

export { hasLangfuseCredentials }; 