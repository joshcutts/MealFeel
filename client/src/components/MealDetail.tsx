import {
  Box,
  TextField,
  MenuItem,
  Typography,
  Button,
  Paper,
  Grid,
  CircularProgress,
  Alert,
} from '@mui/material';
import { useNavigate, useParams } from 'react-router-dom';
import { useState, useEffect } from 'react';
import { mealsService } from '../services/meals';
import type { Meal } from '../types/types';

const mealTypes = ['breakfast', 'lunch', 'dinner'];

interface MealDetailProps {
  meals: Meal[];
  loading: boolean;
  setLoading: (loading: boolean) => void;
  onUpdateMeals: (meal: Meal) => void;
}

export default function MealDetail({ meals, loading, setLoading, onUpdateMeals }: MealDetailProps) {
  const navigate = useNavigate();
  const { id } = useParams();
  const [error, setError] = useState<string | null>(null);
  const [meal, setMeal] = useState<Meal | null>(null);

  // Form state based on actual meal data
  const [form, setForm] = useState({
    date: '',
    mealType: '',
    dishes: '',
    ingredients: '',
    symptoms: '',
  });

  useEffect(() => {
    const fetchMeal = async () => {
      if (!id) {
        setError('No meal ID provided');
        setLoading(false);
        return;
      }

      try {
        setLoading(true);
        const fetchedMeal = await mealsService.fetchMealById(parseInt(id));
        setMeal(fetchedMeal);
        
        // Update form with real meal data
        setForm({
          date: fetchedMeal.date,
          mealType: fetchedMeal.meal_type || '',
          dishes: fetchedMeal.dishes?.join(', ') || '',
          ingredients: fetchedMeal.ingredients?.join(', ') || '',
          symptoms: fetchedMeal.symptoms || '',
        });
      } catch (err) {
        console.error('Error fetching meal:', err);
        setError('Failed to load meal details');
      } finally {
        setLoading(false);
      }
    };

    fetchMeal();
  }, [id]);

  const handleChange = (field: string) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setForm((prev) => ({ ...prev, [field]: e.target.value }));
  };

  const handleSubmit = async () => {
    if (!id) {
      setError('No meal ID provided');
      return;
    }
    try {
      const updatedMeal = await mealsService.updateMeal(parseInt(id), form as unknown as Partial<Meal>);
      onUpdateMeals(updatedMeal);
      navigate('/');
    } catch (err) {
      console.error('Error updating meal:', err);
      setError('Failed to update meal');
    }
  };

  const handleCancel = () => {
    navigate('/');
  };

  if (loading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', mt: 4 }}>
        <CircularProgress />
      </Box>
    );
  }

  if (error) {
    return (
      <Box sx={{ maxWidth: 800, mx: 'auto', mt: 4, px: 2 }}>
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
        <Button variant="outlined" onClick={handleCancel}>
          Back to Meals
        </Button>
      </Box>
    );
  }

  if (!meal) {
    return (
      <Box sx={{ maxWidth: 800, mx: 'auto', mt: 4, px: 2 }}>
        <Alert severity="warning" sx={{ mb: 2 }}>
          Meal not found
        </Alert>
        <Button variant="outlined" onClick={handleCancel}>
          Back to Meals
        </Button>
      </Box>
    );
  }

  return (
    <Box sx={{ maxWidth: 800, mx: 'auto', mt: 4, px: 2 }}>
      <Typography variant="h5" fontWeight="bold" gutterBottom>
        Edit Meal Details
      </Typography>

      <Paper sx={{ p: 3, borderRadius: 3 }}>
        {/* Section 1: Basic Info */}
        <Typography variant="subtitle1" gutterBottom>
          Basic Info
        </Typography>
        <Grid container spacing={2}>
          <Grid item xs={12} sm={6}>
            <TextField
              fullWidth
              label="Date"
              type="date"
              value={new Date(form.date).toISOString().split('T')[0]}
              onChange={handleChange('date')}
              InputLabelProps={{ shrink: true }}
            />
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField
              fullWidth
              select
              label="Meal Type"
              value={form.mealType}
              onChange={handleChange('mealType')}
            >
              {mealTypes.map((type) => (
                <MenuItem key={type} value={type}>
                  {type.charAt(0).toUpperCase() + type.slice(1)}
                </MenuItem>
              ))}
            </TextField>
          </Grid>
        </Grid>

        <Box mt={3}>
          <Typography variant="subtitle1" gutterBottom>Dishes</Typography>
          <TextField
            fullWidth
            value={form.dishes}
            onChange={handleChange('dishes')}
            helperText="Comma-separated dish names"
          />
        </Box>

        {/* Section 2: Ingredients */}
        <Box mt={3}>
          <Typography variant="subtitle1" gutterBottom>
            Ingredients
          </Typography>
          <TextField
            fullWidth
            multiline
            minRows={2}
            value={form.ingredients}
            onChange={handleChange('ingredients')}
            placeholder="List all known ingredients"
          />
        </Box>

        {/* Section 3: Symptoms */}
        <Box mt={3}>
          <Typography variant="subtitle1" gutterBottom>
            Post-Meal Symptoms or Feelings
          </Typography>
          <TextField
            fullWidth
            multiline
            minRows={3}
            placeholder="e.g. Felt tired after eating, bloated, etc."
            value={form.symptoms}
            onChange={handleChange('symptoms')}
          />
        </Box>

        {/* Buttons */}
        <Box mt={4} display="flex" justifyContent="space-between">
          <Button variant="outlined" color="secondary" onClick={handleCancel}>
            Cancel
          </Button>
          <Button variant="contained" color="primary" onClick={handleSubmit}>
            Save Changes
          </Button>
        </Box>
      </Paper>
    </Box>
  );
}
