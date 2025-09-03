import {
  Box,
  Paper,
  TextField,
  IconButton,
  InputAdornment,
  Typography,
  CircularProgress,
  Alert,
  Snackbar,
} from '@mui/material';
import MicIcon from '@mui/icons-material/Mic';
import AddPhotoAlternateIcon from '@mui/icons-material/AddPhotoAlternate';
import SendIcon from '@mui/icons-material/Send';
import { useNavigate } from 'react-router-dom';
import { useState, useCallback } from 'react';
import axios from 'axios';
import MealList from './MealList';
import PhotoUploadModal from './PhotoUploadModal';
import type { Meal } from '../types/types';

interface MealTrackerProps {
  meals: Meal[];
  loading: boolean;
  onAddMeal: (text: string) => void;
}

export default function MealTracker({ meals, loading, onAddMeal }: MealTrackerProps) {
  const [input, setInput] = useState('');
  const [submitting] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [photoModalOpen, setPhotoModalOpen] = useState(false);
  const [snackbar, setSnackbar] = useState<{
    open: boolean;
    message: string;
    severity: 'success' | 'error' | 'info';
  }>({ open: false, message: '', severity: 'success' });
  const navigate = useNavigate();


  const showSnackbar = (message: string, severity: 'success' | 'error' | 'info') => {
    setSnackbar({ open: true, message, severity });
  };

  const handleCloseSnackbar = () => {
    setSnackbar({ ...snackbar, open: false });
  };

  const handleEdit = useCallback((meal: Meal) => {
    navigate(`/meals/${meal.id}`)
  }, [navigate])

  const handleDelete = useCallback((meal: Meal) => {
    console.log('TODO: delete meal', meal.id)
  }, [])

  if (loading) return <p>Loading meals...</p>;

  const handlePhotoSubmit = async (file: File) => {
    setUploadingPhoto(true);
    showSnackbar('Analyzing your photo...', 'info');

    const formData = new FormData();
    formData.append('photo', file);

    try {
      const res = await axios.post('/api/photos', formData);
      const smartCaloriesText = res.data.text;
      console.log('Photo interpreted as:', smartCaloriesText);

      // Send the interpreted text up to App to create the meal
      onAddMeal(smartCaloriesText);
      showSnackbar('Photo uploaded and meal logged successfully! 📸✨', 'success');
      
    } catch (err) {
      console.error('Error uploading photo:', err);
      showSnackbar('Failed to process photo. Please try again.', 'error');
    } finally {
      setUploadingPhoto(false);
    }
  };

  return (
    <Box
      sx={{
        maxWidth: 800,
        mx: 'auto',
        mt: 4,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
      }}
    >
      {/* Input Section */}
      <Paper
        elevation={3}
        sx={{
          p: 2,
          width: '100%',
          display: 'flex',
          alignItems: 'center',
          mb: 4,
          position: 'relative',
        }}
      >
        {submitting && (
          <Box
            sx={{
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: 'rgba(255, 255, 255, 0.9)',
              zIndex: 1,
              borderRadius: 1,
            }}
          >
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
              <CircularProgress size={24} />
              <Typography variant="body2" color="text.secondary">
                Processing your meal...
              </Typography>
            </Box>
          </Box>
        )}
        
        <TextField
          fullWidth
          placeholder="Log your meal here..."
          multiline
          minRows={3}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={submitting}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <IconButton disabled={submitting}>
                  <MicIcon />
                </IconButton>
                <IconButton 
                  onClick={() => setPhotoModalOpen(true)}
                  disabled={submitting || uploadingPhoto}
                >
                  {uploadingPhoto ? (
                    <CircularProgress size={20} />
                  ) : (
                    <AddPhotoAlternateIcon />
                  )}
                </IconButton>
              </InputAdornment>
            ),
            endAdornment: (
              <InputAdornment position="end">
                <IconButton 
                  onClick={() => onAddMeal(input)} 
                  disabled={!input.trim() || submitting}
                >
                  {submitting ? (
                    <CircularProgress size={20} />
                  ) : (
                    <SendIcon />
                  )}
                </IconButton>
              </InputAdornment>
            ),
          }}
        />
      </Paper>

      {/* Logged Meals */}
      <Paper sx={{ p: 2, width: '100%' }}>
        <Typography variant="h6" fontWeight="bold" gutterBottom>
          Logged Meals
        </Typography>
        <MealList
          meals={meals}
          onEdit={handleEdit}
          onDelete={handleDelete}
        />
      </Paper>

      {/* Photo Upload Modal */}
      <PhotoUploadModal
        open={photoModalOpen}
        onClose={() => setPhotoModalOpen(false)}
        onSubmit={handlePhotoSubmit}
        uploading={uploadingPhoto}
      />

      {/* Success/Error Snackbar */}
      <Snackbar
        open={snackbar.open}
        autoHideDuration={4000}
        onClose={handleCloseSnackbar}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        <Alert
          onClose={handleCloseSnackbar}
          severity={snackbar.severity}
          sx={{ width: '100%' }}
        >
          {snackbar.message}
        </Alert>
      </Snackbar>
    </Box>
  );
}
