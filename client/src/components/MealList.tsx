import React from 'react';
import {
  Box,
  List,
  ListItemButton,
  Typography,
  IconButton,
  Divider,
} from '@mui/material';
import DeleteIcon from '@mui/icons-material/Delete';
import type { Meal } from '../types/types';

type MealListProps = {
  meals: Meal[];
  onEdit?: (meal: Meal) => void;
  onDelete?: (meal: Meal) => void;
};

const MealList: React.FC<MealListProps> = React.memo(({ meals, onEdit, onDelete }) => {
  const MEAL_TYPE_PRIORITY: Record<string, number> = { breakfast: 0, lunch: 1, dinner: 2 };

  const sortedMeals = [...meals].sort((a, b) => {
    const byDate = new Date(b.date).getTime() - new Date(a.date).getTime();
    if (byDate !== 0) return byDate;

    const aType = (a.meal_type || '').toLowerCase();
    const bType = (b.meal_type || '').toLowerCase();
    const aPriority = MEAL_TYPE_PRIORITY[aType];
    const bPriority = MEAL_TYPE_PRIORITY[bType];
    if (aPriority !== bPriority) return aPriority - bPriority;

    return (b.id ?? 0) - (a.id ?? 0);
  });
  
  return (
    <List>
      {sortedMeals.map((meal) => (
        <Box key={meal.id}>
          <ListItemButton
            onClick={() => onEdit?.(meal)}
            sx={{
              alignItems: 'flex-start',
              borderRadius: 2,
              border: '2px solid',
              borderColor: 'primary.light',
              '&:hover': { backgroundColor: 'grey.200' },
              py: 1.5,
              px: 2,
              mb: 1,
            }}
          >
            <Box sx={{ display: 'flex', flexDirection: 'column', width: '100%' }}>
              <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                <Box sx={{ minWidth: '35%' }}>
                  <Typography variant="subtitle1" fontWeight="bold">
                    {meal.meal_type}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    {new Date(meal.date).toLocaleDateString('en-US', {
                      weekday: 'long',
                      month: 'long',
                      day: 'numeric',
                      year: 'numeric',
                    })}
                  </Typography>
                </Box>
                <Box sx={{ flexGrow: 1 }}>
                  <Typography variant="body1">
                    {meal.dishes?.join(', ')}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    {meal.symptoms
                      ? `Feeling: ${meal.symptoms}`
                      : 'Add post-meal symptoms'}
                  </Typography>
                </Box>
                <Box>
                  <IconButton size="small" onClick={(e) => { e.stopPropagation(); onDelete?.(meal); }}>
                    <DeleteIcon fontSize="small" />
                  </IconButton>
                </Box>
              </Box>
            </Box>
          </ListItemButton>
          <Divider />
        </Box>
      ))}
    </List>
  );
});

export default MealList;
