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