import { Router } from 'express';
import { logMeal, getMeals, getMealById, updateMeal } from '../controllers/meals.controller';

const router = Router();

// GET /api/meals - get list of meals (optionally filter by user or date)
router.get('/', getMeals);

// GET /api/meals/:id - get a specific meal by ID
router.get('/:id', getMealById);

// POST /api/meals - log a new meal
router.post('/', logMeal);

// PUT /api/meals/:id - update a meal
router.patch('/:id', updateMeal);

export default router;
