import { Request, Response } from 'express';
import db from '../config/db';
import { embedText } from '../utils/embed';
import OpenAI from 'openai';
import Instructor from "@instructor-ai/instructor"
import { z } from "zod"
import dotenv from 'dotenv';
import { createTracedOpenAIClient, safeFlushLangfuse } from '../utils/langfuse-wrapper';

dotenv.config();

// Initialize OpenAI client with safe Langfuse tracing
const oai = createTracedOpenAIClient();

// Patch the OpenAI client with Instructor
const client = Instructor({
  client: oai,
  mode: "FUNCTIONS"
})

const IngredientListSchema = z.array(z.string());

const MealSchema = z.object({
  date: z.string().default(() => new Date().toISOString().slice(0, 10)), // YYYY-MM-DD
  meal_type: z.enum(['breakfast', 'lunch', 'dinner']).nullable().optional(),
  dishes: z.array(z.string()).min(1),
  symptoms: z.string().nullable().optional(),
  ingredients: z.array(z.string()).nullable().optional(), // will be added after dishes
  meal_text: z.string().nullable().optional(),            // will be added after summary
});

const initialPrompt = `
You are a helpful assistant designed to extract structured meal information from freeform user input.

The user will describe a meal they had, possibly including the type of meal (breakfast, lunch, or dinner), the dishes they ate, and how they felt afterwards.

Your task is to parse this description and return a structured JSON object that conforms to the following schema:

MealSchema = {
  date: string // Format: YYYY-MM-DD (default to today's date if not specified),
  meal_type: 'breakfast' | 'lunch' | 'dinner' | undefined,
  dishes: string[] // List of dishes the user explicitly mentions (e.g., 'enchiladas', 'black beans'),
  symptoms: string | undefined // How the user felt after the meal, if provided,
  ingredients: string[] | undefined // Leave this empty for now — to be filled later by another process,
  meal_text: string | undefined // Leave this empty for now — to be filled later by another process,
}

**Guidelines:**
- Use today's date as the default for \`date\` if no specific date is mentioned.
- Infer \`meal_type\` if a time of day is mentioned or use clues from context (e.g., "breakfast burrito" implies breakfast).
- \`dishes\` should only include specific food items or courses explicitly named by the user.
- \`symptoms\` should summarize any feelings or reactions after the meal (e.g., bloated, tired, energetic).
- \`ingredients\` will not be populated by you. Leave it as \`undefined\` or an empty array.
- \`meal_text\` may include the original user input to preserve context for downstream processing.

**Example:**

User input:
"Today I had enchiladas, black beans and mexican rice for dinner. Afterwards I felt bloated."

Expected response:
{
  "date": "2025-05-30",
  "meal_type": "dinner",
  "dishes": ["enchiladas", "black beans", "mexican rice"],
  "symptoms": "bloated",
  "ingredients": [],
  "meal_text": "Today I had enchiladas, black beans and mexican rice for dinner. Afterwards I felt bloated."
}

Always return a valid JSON object that matches this schema. If you are unsure about a field, omit it or set it to \`undefined\`, unless required by the schema.
`.trim();

export const ingredientExtractionPrompt = `
You are a nutritionist assistant. Your task is to extract a list of likely ingredients from a list of dish names provided by the user.

Each input will be a list of dish names. Based on your culinary and nutritional knowledge, return a single flat JSON array of ingredients that are likely to appear in these dishes.

Prioritize identifying:
- Core ingredients (e.g., tortillas, beans, rice)
- Common allergens or symptom-triggering items (e.g., dairy, gluten, soy, tomatoes, onions, garlic, spicy peppers)
- Typical condiments, sauces, and seasonings if they are strongly associated with the dish

**Rules:**
- Do NOT include quantities or preparation methods.
- Flatten the ingredients across all dishes (no nesting).
- Remove duplicates.
- Keep all ingredients in lowercase.
- If a dish could be made with or without a triggering ingredient (e.g., sour cream), include it if it is commonly served with the dish.

**Example Input:**
["enchiladas", "black beans", "mexican rice"]

**Expected Output:**
\`\`\`json
[
  "corn tortillas",
  "cheese",
  "black beans",
  "tomatoes",
  "onions",
  "garlic",
  "cumin",
  "chili powder",
  "rice",
  "vegetable oil",
  "salt",
  "cilantro"
]
\`\`\`

Return only the JSON array of ingredients. Do not include any explanation or extra text.
`.trim();


const summarizePrompt = `
You are a clinical nutrition assistant helping to generate detailed and semantically rich summaries of meals for downstream analysis.

Given structured meal data including the date, meal type, list of dishes, ingredients, and any reported symptoms, your task is to generate a single, complete, descriptive sentence that summarizes this meal in as much useful detail as possible.

**Guidelines:**
- Include the full date.
- Mention the meal type (e.g., breakfast, lunch, dinner) explicitly.
- List all dishes by name, ideally in a natural flowing sentence.
- include core ingredients or notable items as specified in the provided json (e.g., "which included garlic and sour cream").
- Include any symptoms or reactions the user experienced, phrased naturally.
- Use clinical and descriptive language where possible (e.g., "reported feeling bloated and fatigued").
- Avoid vague phrases like "some food" or "a few things"; be precise.
- The output should be provide rich detail to aid in embedding and later retrieval.
- Do not include any meal name, dish name, ingredient or symptom not contained in the provided json

**Example input:**
{
  "date": "2025-05-30",
  "meal_type": "dinner",
  "dishes": ["enchiladas", "black beans", "mexican rice"],
  "ingredients": ["corn tortillas", "cheese", "black beans", "tomatoes", "onions", "garlic", "cumin", "rice"],
  "symptoms": "felt bloated and tired"
}

**Expected output:**
"On May 30, 2025, the user had dinner consisting of enchiladas, black beans, and Mexican rice, which included ingredients such as cheese, garlic, and cumin, and afterwards reported feeling bloated and tired."
`

// POST /api/meals
export async function logMeal(req: Request, res: Response): Promise<void> {
  try {
    const { text, session_id } = req.body;

    if (!text) {
      res.status(400).json({ error: 'text is required'});
      return;
    }

    const user_id = 204; // hard code id for Proof of concept
    const traceSessionId = session_id || `meal_session_${user_id}_${Date.now()}`;

    console.log(`🍽️ Processing meal: "${text}" for user ${user_id}`);

    // Step 1: Parse meal with safe Langfuse tracing using Instructor
    const meal = await Instructor({
      client: createTracedOpenAIClient({
        generationName: "meal-parsing",
        userId: user_id.toString(),
        sessionId: traceSessionId,
        metadata: {
          text_length: text.length,
          endpoint: "/api/meals"
        },
        tags: ["meal", "parsing", "structured-data"]
      }),
      mode: "FUNCTIONS"
    }).chat.completions.create({
      model: 'gpt-4o',
      messages: [
        {role: "system", content: initialPrompt},
        {role: "user", content: text}
      ],
      response_model: {schema: MealSchema, name: 'Meal'}
    });

    // Step 2: Get ingredients from OpenAI given dishes with safe Langfuse tracing
    const ingredientResponse = await createTracedOpenAIClient({
      generationName: "ingredient-extraction",
      userId: user_id.toString(),
      sessionId: traceSessionId,
      metadata: {
        dishes: meal.dishes,
        dish_count: meal.dishes.length
      },
      tags: ["meal", "ingredients", "extraction"]
    }).chat.completions.create({
      model: 'gpt-4o',
      response_format: { "type": "json_object" },
      messages: [
        {role: 'system', content: ingredientExtractionPrompt},
        {role: 'user', content: `Dishes: ${meal.dishes.join(', ')}`}
      ],
    });

    console.log(ingredientResponse.choices[0].message.content)
    const ingredientResponseData = JSON.parse(ingredientResponse.choices[0].message.content || '{}')
    
    // Handle both flat array and structured object responses
    let ingredients: string[] = [];
    if (Array.isArray(ingredientResponseData)) {
      ingredients = ingredientResponseData;
    } else if (typeof ingredientResponseData === 'object' && ingredientResponseData !== null) {
      // If it's an object with dish names as keys, flatten all ingredient arrays
      const allIngredients = Object.values(ingredientResponseData).flat();
      // Remove duplicates and ensure all are strings
      ingredients = [...new Set(allIngredients.filter(item => typeof item === 'string'))];
    } else {
      throw new Error('Ingredients response was not a valid array or object');
    }

    meal.ingredients = ingredients;

    // Step 3: Get summary from OpenAI with safe Langfuse tracing
    const summaryResponse = await createTracedOpenAIClient({
      generationName: "meal-summarization",
      userId: user_id.toString(),
      sessionId: traceSessionId,
      metadata: {
        meal_type: meal.meal_type,
        has_symptoms: !!meal.symptoms,
        ingredient_count: ingredients.length
      },
      tags: ["meal", "summarization", "clinical"]
    }).chat.completions.create({
      model: 'gpt-4o',
      messages: [
        {role: 'system', content: summarizePrompt},
        {role: 'user', content: JSON.stringify(meal)}
      ],
    });

    const summary = summaryResponse.choices[0].message.content?.trim();
    if (!summary) throw new Error('Failed to generate meal summary');
    meal.meal_text = summary;

    // Step 4: Embed meal_text with Langfuse tracing
    const embedding = await embedText(meal.meal_text, {
      context: 'meal_logging',
      userId: user_id.toString()
    });

    const result = await db.query(
      `
      INSERT INTO meals
        (user_id, date, meal_type, dishes, ingredients, symptoms, meal_text, embedding)
      VALUES
        ($1, $2, $3, $4, $5, $6, $7, $8)
      RETURNING *;
      `,
      [
        user_id,
        meal.date,
        meal.meal_type || null,
        meal.dishes,
        meal.ingredients,
        meal.symptoms || null,
        meal.meal_text,
        `[${embedding.join(', ')}]`,
      ]
    );

    // Flush Langfuse events (important for serverless environments)
    await safeFlushLangfuse(oai);

    console.log(`✅ Successfully logged meal for user ${user_id}: ${meal.dishes.join(', ')}`);
    
    res.status(201).json({
      ...result.rows[0],
      debug: {
        session_id: traceSessionId,
        ingredients_extracted: ingredients.length,
        has_symptoms: !!meal.symptoms
      }
    });
  } catch (err) {
    console.error('❌ Error logging meal:', err);
    // Try to flush any pending Langfuse events even on error
    await safeFlushLangfuse(oai);
    res.status(500).json({ error: 'Failed to log meal' });
  }
}

// GET /api/meals
export async function getMeals(_req: Request, res: Response) {
  try {
    // For now, no filtering — return all meals (proof of concept)
    const result = await db.query(
      `SELECT * FROM meals ORDER BY date DESC;`
    );

    res.json(result.rows);
  } catch (err) {
    console.error('❌ Error getting meals:', err);
    res.status(500).json({ error: 'Failed to fetch meals' });
  }
}

// GET /api/meals/:id
export async function getMealById(req: Request, res: Response) {
  try {
    const { id } = req.params;
    
    if (!id || isNaN(parseInt(id))) {
      res.status(400).json({ error: 'Invalid meal ID' });
      return;
    }

    const result = await db.query(
      `SELECT * FROM meals WHERE id = $1;`,
      [parseInt(id)]
    );

    if (result.rows.length === 0) {
      res.status(404).json({ error: 'Meal not found' });
      return;
    }

    res.json(result.rows[0]);
  } catch (err) {
    console.error('❌ Error getting meal by ID:', err);
    res.status(500).json({ error: 'Failed to fetch meal' });
  }
}

export async function updateMeal(req: Request, res: Response) {
  try {
    const { id } = req.params;
    const { date, mealType, dishes, ingredients, symptoms, meal_text } = req.body;

    if (!id || isNaN(parseInt(id))) {
      res.status(400).json({ error: 'Invalid meal ID' });
      return;
    }

    const dishesArray = dishes.split(',').map((dish: string) => dish.trim());
    const ingredientsArray = ingredients.split(',').map((ingredient: string) => ingredient.trim());

    const result = await db.query(
      `UPDATE meals SET date = $1, meal_type = $2, dishes = $3, ingredients = $4, symptoms = $5, meal_text = $6 WHERE id = $7 RETURNING *;`,
      [date, mealType, dishesArray, ingredientsArray, symptoms, meal_text, parseInt(id)]
    );

    res.json(result.rows[0]);
  } catch (err) {
    console.error('❌ Error updating meal:', err);
    res.status(500).json({ error: 'Failed to update meal' });
  }
}