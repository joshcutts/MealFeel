import { useState, useEffect } from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { mealsService } from './services/meals';
import Layout from './components/Layout';
import MealTracker from './components/MealTracker';
import InsightFinder from './components/InsightFinder';
import MealDetail from './components/MealDetail';
import type { Meal } from './types/types';

export default function App() {
  const [meals, setMeals] = useState<Meal[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchMeals = async () => {
      try {
        const meals = await mealsService.fetchMeals();
        setMeals(meals);
      } catch (error) {
        console.error('Error fetching meals:', error);
      } finally {
        setLoading(false);
      }
    };

    fetchMeals();
  }, []);

  const handleUpdateMeals = (updatedMeal: Meal) => {
    setMeals((prev) => prev.map((m) => (m.id === updatedMeal.id ? updatedMeal : m)));
  };

  const handleAddMeal = async (text: string) => {
    try {
      const newMeal = await mealsService.createMeal({ text });
      setMeals((prev) => [...prev, newMeal]);
    } catch (error) {
      console.error('Error creating new meal:', error);
    }
  };

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Layout />}>
          <Route index element={<MealTracker meals={meals} loading={loading} onAddMeal={handleAddMeal} />} />
          <Route path="insights" element={<InsightFinder />} />
          <Route path="meals/:id" element={<MealDetail meals={meals} loading={loading} setLoading={setLoading} onUpdateMeals={handleUpdateMeals} />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}