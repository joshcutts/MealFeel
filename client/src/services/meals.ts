import axios from 'axios';

export interface Meal {
  id: number;
  user_id: number;
  date: string;
  meal_type: string;
  dishes: string[];
  ingredients: string[];
  symptoms: string;
  meal_text: string;
}

export interface MealInput {
  text: string;
  session_id?: string;
}

export interface MealResponse {
  id: number;
  user_id: number;
  date: string;
  meal_type: string;
  dishes: string[];
  ingredients: string[];
  symptoms: string;
  meal_text: string;
  debug?: {
    session_id: string;
    ingredients_extracted: number;
    has_symptoms: boolean;
  };
}

// API base URL - adjust based on your setup
const API_BASE_URL = '/api';

export const mealsService = {
  // Fetch all meals
  async fetchMeals(): Promise<Meal[]> {
    const response = await axios.get<Meal[]>(`${API_BASE_URL}/meals`);
    return response.data;
  },

  // Fetch a specific meal by ID
  async fetchMealById(id: number): Promise<Meal> {
    const response = await axios.get<Meal>(`${API_BASE_URL}/meals/${id}`);
    return response.data;
  },

  // Create a new meal
  async createMeal(mealData: MealInput): Promise<MealResponse> {
    const response = await axios.post<MealResponse>(`${API_BASE_URL}/meals`, mealData);
    return response.data;
  },

  // Update a meal
  async updateMeal(id: number, mealData: Partial<Meal>): Promise<Meal> {
    const response = await axios.patch<Meal>(`${API_BASE_URL}/meals/${id}`, mealData);
    return response.data;
  },

  // Delete a meal
  async deleteMeal(id: number): Promise<void> {
    await axios.delete(`${API_BASE_URL}/meals/${id}`);
  }
};

export default mealsService;
