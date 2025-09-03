import { Request, Response } from 'express';
import db from '../config/db';
import { embedText } from '../utils/embed';
import OpenAI from 'openai';
import Instructor from "@instructor-ai/instructor";
import { z } from "zod";
import dotenv from 'dotenv';
import { createTracedOpenAIClient, safeFlushLangfuse } from '../utils/langfuse-wrapper';

dotenv.config();

// Initialize OpenAI client with safe Langfuse tracing
const oai = createTracedOpenAIClient();

// Patch the OpenAI client with Instructor
const client = Instructor({
  client: oai,
  mode: "FUNCTIONS"
});

// Schema for query intent classification
const QueryIntentSchema = z.object({
  intent: z.enum(['meal_recall', 'symptom_analysis', 'general']),
  confidence: z.number().min(0).max(1),
  reasoning: z.string(),
  time_range: z.string().nullable().optional(), // e.g. "last week", "yesterday", "today"
  symptom: z.string().nullable().optional(), // e.g. "indigestion", "headache", "bloated"
  ingredients_mentioned: z.array(z.string()).nullable().optional() // e.g. ["dairy", "eggs"]
});

const intentClassificationPrompt = `
You are an AI assistant that classifies user queries about food and health tracking. 

Classify the user's query into one of these categories:

1. **meal_recall**: User wants to know what they ate (e.g., "What did I eat last week?", "When did I last have eggs?")
2. **symptom_analysis**: User wants to understand connections between meals and symptoms (e.g., "What foods cause my headaches?", "Which meals make me bloated?")
3. **general**: General questions about nutrition, health, or other topics not specific to their meal data

For each query, also extract:
- time_range: Any time reference mentioned (e.g., "last week", "yesterday", "today", "this month")
- symptom: Any symptom, feeling, or reaction mentioned - be broad and inclusive (e.g., "headache", "bloated", "nauseous", "tired", "baby spit up", "stomach ache", "rash", "mood changes")
- ingredients_mentioned: Any specific ingredients or food types mentioned (e.g., "dairy", "gluten", "spicy food")

IMPORTANT: For symptom extraction, include phrases like "baby spit up", "stomach upset", "feel sick", etc. Don't just look for single words.

Provide your reasoning for the classification.
`;

const responseGenerationPrompt = `
You are a helpful nutrition tracking assistant. Your role is to help users understand their eating patterns and potential connections between foods and how they feel.

IMPORTANT SAFETY GUIDELINES:
- You are NOT a doctor or nutritionist
- Do NOT provide medical advice or diagnoses
- Always suggest consulting healthcare professionals for medical concerns
- Use cautious language like "might", "could suggest", "patterns suggest"
- Emphasize that correlation does not equal causation

When responding to queries:

1. **For meal recall queries**: 
   - Provide a clear, organized summary of the user's meals within the requested timeframe
   - Preserve the formatting of the meal data provided (line breaks, bullet points, etc.)
   - Use the meal data exactly as formatted in the context

2. **For symptom analysis queries**: 
   - Present the data objectively
   - Highlight any patterns you observe
   - Suggest potential correlations cautiously
   - Always recommend consulting with healthcare providers
   - Include disclaimers about the limitations of the analysis
   - Preserve formatting for readability
   - Ignore common ingredients like sugar, salt, pepper, etc.

3. **CRITICAL FORMATTING REQUIREMENTS:**
   - ALWAYS preserve line breaks exactly as provided in the meal data
   - Each date should be on its own line
   - Each meal should be on its own line
   - DO NOT combine multiple meals into a single paragraph
   - Copy the exact structure and line breaks from the provided context
   - When you see \\n in the data, treat it as a line break in your response

The user's meal data will be provided with specific formatting. You MUST preserve this exact formatting in your response, including all line breaks and spacing.
`;

interface MealRecord {
  id: number;
  user_id: number;
  date: string;
  meal_type: string;
  dishes: string[];
  ingredients: string[];
  symptoms: string;
  meal_text: string;
  similarity?: number;
}

// POST /api/chat
export async function handleChatQuery(req: Request, res: Response): Promise<void> {
  try {
    const { query, user_id = 204, session_id } = req.body; // Default user_id for POC

    if (!query) {
      res.status(400).json({ error: 'query is required' });
      return;
    }

    console.log(`🔍 Processing query: "${query}" for user ${user_id}`);

    // Generate session ID if not provided (for grouping related chat interactions)
    const traceSessionId = session_id || `chat_session_${user_id}_${Date.now()}`;

    // Step 1: Classify the query intent with safe Langfuse tracing using Instructor
    const intent = await Instructor({
      client: createTracedOpenAIClient({
        generationName: "intent-classification",
        userId: user_id.toString(),
        sessionId: traceSessionId,
        metadata: {
          query_length: query.length,
          endpoint: "/api/chat"
        },
        tags: ["chat", "rag", "intent-classification"]
      }),
      mode: "FUNCTIONS"
    }).chat.completions.create({
      model: 'gpt-4o',
      messages: [
        { role: "system", content: intentClassificationPrompt },
        { role: "user", content: query }
      ],
      response_model: { schema: QueryIntentSchema, name: 'QueryIntent' }
    });

    console.log(`🎯 Intent classified as: ${intent.intent} (confidence: ${intent.confidence})`);
    console.log(`🔍 Extracted - Symptom: "${intent.symptom}", Ingredients: ${JSON.stringify(intent.ingredients_mentioned)}`);

    let meals: MealRecord[] = [];
    let analysisContext = '';

    // Step 2: Retrieve relevant meals based on intent
    if (intent.intent === 'meal_recall') {
      meals = await retrieveMealsForRecall(user_id, intent.time_range || undefined, query);
      analysisContext = formatMealsForRecall(meals, intent.time_range || undefined);
      console.log('Analysis context:', analysisContext);
    } else if (intent.intent === 'symptom_analysis') {
      const analysisResult = await performSymptomAnalysis(user_id, intent.symptom || undefined, intent.ingredients_mentioned || undefined, query);
      meals = analysisResult.meals;
      analysisContext = analysisResult.analysisContext;
    } else {
      // General queries - we might still want to provide some context
      analysisContext = "This appears to be a general nutrition question not specific to your meal data.";
    }

    // Step 3: Generate response - for meal recall, format directly to preserve structure
    let answer: string = '';
    
    if (intent.intent === 'meal_recall') {
      // For meal recall, provide a brief intro and then the formatted data
      const intro = `Here are your meals${intent.time_range ? ` from ${intent.time_range}` : ''}:\n`;
      const disclaimer = `\n\nThis summary shows ${meals.length} meals from your tracking data. If you have any health concerns or notice patterns in how you feel after eating certain foods, it's always a good idea to discuss them with a healthcare professional.`;
      answer = intro + analysisContext + disclaimer;
    } else {
      // For other query types, use OpenAI to generate response with safe Langfuse tracing
      const response = await createTracedOpenAIClient({
        generationName: "response-generation",
        userId: user_id.toString(),
        sessionId: traceSessionId,
        metadata: {
          intent: intent.intent,
          confidence: intent.confidence,
          meals_found: meals.length,
          query_type: intent.intent,
          has_symptom: !!intent.symptom,
          has_time_range: !!intent.time_range,
          has_ingredients: !!(intent.ingredients_mentioned && intent.ingredients_mentioned.length > 0)
        },
        tags: ["chat", "rag", "response-generation", intent.intent]
      }).chat.completions.create({
        model: 'gpt-4o',
        messages: [
          { role: "system", content: responseGenerationPrompt },
          {
            role: "user",
            content: `
Query: "${query}"
Intent: ${intent.intent}
Reasoning: ${intent.reasoning}

Meal Data and Analysis:
${analysisContext}

Please provide a helpful response based on this information.
            `
          }
        ]
      });
      answer = response.choices[0].message.content || 'Unable to generate response';
    }

    // Flush Langfuse events (important for serverless environments)
    await safeFlushLangfuse(oai);

    res.json({
      query,
      intent: intent.intent,
      confidence: intent.confidence,
      meals_found: meals.length,
      answer,
      result: answer, // Legacy compatibility - frontend expects this field
      debug: {
        time_range: intent.time_range || undefined,
        symptom: intent.symptom || undefined,
        ingredients_mentioned: intent.ingredients_mentioned || undefined,
        session_id: traceSessionId
      }
    });

  } catch (err) {
    console.error('❌ Error processing chat query:', err);
    // Try to flush any pending Langfuse events even on error
    await safeFlushLangfuse(oai);
    res.status(500).json({ error: 'Failed to process query' });
  }
}

// Extract symptom-related keywords from user query
function extractSymptomKeywords(query: string): string[] {
  const commonSymptoms = [
    'headache', 'migraine', 'bloated', 'bloating', 'nauseous', 'nausea', 
    'tired', 'fatigue', 'energy', 'stomach', 'digest', 'indigestion',
    'cramp', 'pain', 'ache', 'sore', 'hurt', 'uncomfortable',
    'baby', 'spit', 'vomit', 'throw', 'sick', 'ill', 'upset',
    'gas', 'gassy', 'reflux', 'heartburn', 'acid', 'burn',
    'rash', 'itch', 'skin', 'reaction', 'allergy', 'allergic',
    'sleep', 'insomnia', 'restless', 'jittery', 'nervous',
    'mood', 'irritable', 'angry', 'sad', 'depressed', 'anxious'
  ];
  
  const queryLower = query.toLowerCase();
  const foundKeywords: string[] = [];
  
  // Find symptom keywords that appear in the query
  for (const symptom of commonSymptoms) {
    if (queryLower.includes(symptom)) {
      foundKeywords.push(symptom);
    }
  }
  
  // Also extract potential symptom phrases (words ending in common symptom suffixes)
  const symptomPatterns = [
    /(\w+(?:ing|ed|ache|pain|sick|up))/g, // words ending in symptom-like suffixes
    /feel(?:ing)?\s+(\w+)/g,              // "feeling tired", "feel bloated"
    /makes?\s+me\s+(\w+)/g,               // "makes me nauseous"
    /cause[sd]?\s+(\w+)/g,                // "caused headaches"
    /after.*?(\w+(?:ing|ed|ache|pain))/g  // "after eating bloating"
  ];
  
  symptomPatterns.forEach(pattern => {
    const matches = queryLower.matchAll(pattern);
    for (const match of matches) {
      if (match[1] && match[1].length > 3) { // Avoid very short words
        foundKeywords.push(match[1]);
      }
    }
  });
  
  // Remove duplicates and return
  return [...new Set(foundKeywords)];
}

// Parse specific dates like "march 2015", "january 2024"
function parseSpecificDate(timeRange: string): { start: Date; end: Date } | null {
  const months = {
    january: 0, february: 1, march: 2, april: 3, may: 4, june: 5,
    july: 6, august: 7, september: 8, october: 9, november: 10, december: 11,
    jan: 0, feb: 1, mar: 2, apr: 3, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11
  };

  const lowerRange = timeRange.toLowerCase();
  
  // Try to match "month year" pattern (e.g., "march 2015", "jan 2024")
  const monthYearMatch = lowerRange.match(/(\w+)\s+(\d{4})/);
  if (monthYearMatch) {
    const [, monthName, yearStr] = monthYearMatch;
    const monthIndex = months[monthName as keyof typeof months];
    const year = parseInt(yearStr, 10);
    
    if (monthIndex !== undefined && !isNaN(year)) {
      const start = new Date(year, monthIndex, 1);
      const end = new Date(year, monthIndex + 1, 0); // Last day of the month
      return { start, end };
    }
  }
  
  // Try to match "year" only (e.g., "2015", "2024")
  const yearMatch = lowerRange.match(/^(\d{4})$/);
  if (yearMatch) {
    const year = parseInt(yearMatch[1], 10);
    if (!isNaN(year)) {
      const start = new Date(year, 0, 1);
      const end = new Date(year, 11, 31);
      return { start, end };
    }
  }
  
  return null;
}

// Retrieve meals for recall queries (date-based + semantic similarity)
async function retrieveMealsForRecall(user_id: number, time_range?: string, query?: string): Promise<MealRecord[]> {
  let dateFilter = '';
  const queryParams: (number | string)[] = [user_id];

  // Parse time range into SQL date filters
  if (time_range) {
    const now = new Date();
    let startDate: Date | null = null;
    let endDate: Date | null = null;

    if (time_range.includes('today')) {
      startDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    } else if (time_range.includes('yesterday')) {
      startDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
      endDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    } else if (time_range.includes('week')) {
      startDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    } else if (time_range.includes('month') && !time_range.match(/\d{4}/)) {
      // "last month" or similar relative month
      startDate = new Date(now.getFullYear(), now.getMonth() - 1, now.getDate());
    } else {
      // Try to parse specific dates like "march 2015", "january 2024", etc.
      const specificDate = parseSpecificDate(time_range);
      if (specificDate) {
        startDate = specificDate.start;
        endDate = specificDate.end;
      } else {
        // Default to last week if unclear
        startDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
      }
    }

    if (startDate && endDate) {
      // Date range filter
      dateFilter = 'AND date >= $2 AND date <= $3';
      queryParams.push(startDate.toISOString().slice(0, 10));
      queryParams.push(endDate.toISOString().slice(0, 10));
    } else if (startDate) {
      // Single date filter (from startDate onwards)
      dateFilter = 'AND date >= $2';
      queryParams.push(startDate.toISOString().slice(0, 10));
    }
  }

  // Use semantic similarity if we have a specific query
  if (query && query.trim().length > 0) {
    try {
      const queryEmbedding = await embedText(query, { 
        context: 'meal_recall_search', 
        userId: user_id.toString() 
      });
      const embeddingParamIndex = queryParams.length + 1;
      
      const result = await db.query(`
        SELECT *, 
               1 - (embedding <=> $${embeddingParamIndex}::vector) as similarity
        FROM meals 
        WHERE user_id = $1 ${dateFilter}
        ORDER BY similarity DESC, date DESC
        LIMIT 20
      `, [...queryParams, `[${queryEmbedding.join(', ')}]`]);

      return result.rows;
    } catch (err) {
      console.warn('⚠️ Semantic search failed, falling back to date-only search:', err);
    }
  }

  // Fallback to simple date-based query
  const result = await db.query(`
    SELECT * FROM meals 
    WHERE user_id = $1 ${dateFilter}
    ORDER BY date DESC, id DESC
    LIMIT 20
  `, queryParams);

  return result.rows;
}

// Perform symptom analysis with ingredient intersection
async function performSymptomAnalysis(
  user_id: number, 
  symptom?: string, 
  mentioned_ingredients?: string[], 
  query?: string
): Promise<{ meals: MealRecord[], analysisContext: string }> {
  
  let meals: MealRecord[] = [];
  
  // First, try to find meals with matching symptoms
  if (symptom) {
    console.log(`🔍 Searching for symptom: "${symptom}" in database`);
    const result = await db.query(`
      SELECT * FROM meals 
      WHERE user_id = $1 
      AND symptoms ILIKE $2
      ORDER BY date DESC
    `, [user_id, `%${symptom}%`]);
    
    meals = result.rows;
    console.log(`📊 Found ${meals.length} meals with symptom "${symptom}"`);
  }

  // If no symptom extracted, extract symptom keywords from the query itself
  if (meals.length === 0 && query) {
    const symptomKeywords = extractSymptomKeywords(query);
    console.log(`🔍 No symptom extracted by AI, trying keywords from query: ${JSON.stringify(symptomKeywords)}`);
    
    for (const keyword of symptomKeywords) {
      const result = await db.query(`
        SELECT * FROM meals 
        WHERE user_id = $1 
        AND symptoms ILIKE $2
        ORDER BY date DESC
      `, [user_id, `%${keyword}%`]);
      
      if (result.rows.length > 0) {
        meals = result.rows;
        console.log(`📊 Found ${meals.length} meals with symptom keyword "${keyword}"`);
        break; // Use first successful match
      }
    }
  }

  // If no symptom-specific meals found, use semantic search
  if (meals.length === 0 && query) {
    try {
      const queryEmbedding = await embedText(query, { 
        context: 'symptom_analysis_search', 
        userId: user_id.toString() 
      });
      
      const result = await db.query(`
        SELECT *, 
               1 - (embedding <=> $2::vector) as similarity
        FROM meals 
        WHERE user_id = $1
        ORDER BY similarity DESC
        LIMIT 20
      `, [user_id, `[${queryEmbedding.join(', ')}]`]);

      meals = result.rows.filter(meal => meal.similarity > 0.6); // Lowered threshold for better recall
      console.log(`📊 Semantic search found ${meals.length} relevant meals (similarity > 0.6)`);
    } catch (err) {
      console.warn('⚠️ Semantic search failed for symptom analysis:', err);
    }
  }

  if (meals.length === 0) {
    return {
      meals: [],
      analysisContext: "No meals found that match the specified symptoms or criteria."
    };
  }

  // Perform ingredient intersection analysis
  const ingredientAnalysis = analyzeIngredientIntersection(meals);
  
  const analysisContext = `
Found ${meals.length} meals related to your query.

MEALS WITH REPORTED SYMPTOMS:
${meals.map(meal => `
• ${meal.date} (${meal.meal_type || 'meal'}): ${meal.dishes.join(', ')}
  Symptoms: ${meal.symptoms || 'none reported'}
  Key ingredients: ${meal.ingredients.join(', ')}
`).join('')}

INGREDIENT FREQUENCY ANALYSIS:
${ingredientAnalysis.topIngredients.map(item => 
  `• ${item.ingredient}: appears in ${item.count}/${meals.length} meals (${Math.round(item.percentage)}%)`
).join('\n')}

POTENTIAL PATTERN ANALYSIS:
Common ingredients across symptom-related meals: ${ingredientAnalysis.commonIngredients.join(', ') || 'None identified'}

Note: This analysis is based on correlation in your data and should not be considered medical advice.
  `;

  return { meals, analysisContext };
}

// Analyze ingredient intersection and frequency
function analyzeIngredientIntersection(meals: MealRecord[]): {
  topIngredients: Array<{ingredient: string, count: number, percentage: number}>,
  commonIngredients: string[]
} {
  const ingredientCounts: Record<string, number> = {};
  const ignoredIngredients = ['sugar', 'salt', 'pepper', 'sea salt'];
  // Count ingredient frequency across all meals
  meals.forEach(meal => {
    if (meal.ingredients && Array.isArray(meal.ingredients)) {
      meal.ingredients.forEach(ingredient => {
        if (!ignoredIngredients.includes(ingredient)) {
          ingredientCounts[ingredient] = (ingredientCounts[ingredient] || 0) + 1;
        }
      });
    }
  });

  // Sort ingredients by frequency
  const topIngredients = Object.entries(ingredientCounts)
    .map(([ingredient, count]) => ({
      ingredient,
      count,
      percentage: (count / meals.length) * 100
    }))
    .sort((a, b) => b.count - a.count)

    console.log('Top ingredients:', topIngredients);

  // Find ingredients that appear in >50% of symptom meals
  const commonIngredients = topIngredients
    .filter(item => item.percentage > 50)
    .map(item => item.ingredient);

  return { topIngredients, commonIngredients };
}

// Format meals for recall queries
function formatMealsForRecall(meals: MealRecord[], time_range?: string): string {
  if (meals.length === 0) {
    return `No meals found for the specified time period${time_range ? ` (${time_range})` : ''}.`;
  }

  const mealsByDate = meals.reduce((acc, meal) => {
    if (!acc[meal.date]) {
      acc[meal.date] = [];
    }
    acc[meal.date].push(meal);
    return acc;
  }, {} as Record<string, MealRecord[]>);

  let context = `Found ${meals.length} meals${time_range ? ` from ${time_range}` : ''}:\n\n`;

  Object.entries(mealsByDate)
    .sort(([a], [b]) => b.localeCompare(a)) // Sort dates descending
    .forEach(([date, dateMeals]) => {
      const dateString = new Date(date).toLocaleDateString('en-US', { 
        weekday: 'long', 
        year: 'numeric', 
        month: 'long', 
        day: 'numeric' 
      });
      
      context += `\n${dateString}\n`;
      
      dateMeals.forEach(meal => {
        const dishList = meal.dishes.join(', ');
        context += `${meal.meal_type || 'Meal'}: ${dishList}\n`;
        
        if (meal.symptoms) {
          context += `Symptoms: ${meal.symptoms}\n`;
        }
        if (meal.similarity) {
          context += `Relevance: ${Math.round(meal.similarity * 100)}%\n`;
        }
        context += `\n`;
      });
    });

  return context;
}
