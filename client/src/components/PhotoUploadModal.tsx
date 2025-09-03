// src/components/PhotoUploadModal.tsx
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  Typography,
  CircularProgress,
  Box,
} from '@mui/material';
import { useState } from 'react';
import type ChangeEvent from 'react'

type Props = {
  open: boolean;
  onClose: () => void;
  onSubmit: (file: File) => Promise<void>;
  uploading?: boolean;
};

export default function PhotoUploadModal({ open, onClose, onSubmit, uploading = false }: Props) {
  const [selectedImage, setSelectedImage] = useState<File | null>(null);

  const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files?.[0]) {
      setSelectedImage(e.target.files[0]);
    }
  };

  const handleSubmit = async () => {
    if (selectedImage && !uploading) {
      await onSubmit(selectedImage);
      onClose();
      setSelectedImage(null);
    }
  };

  return (
    <Dialog open={open} onClose={!uploading ? onClose : undefined}>
      <DialogTitle>
        {uploading ? 'Processing Photo...' : 'Upload or Take a Photo'}
      </DialogTitle>
      <DialogContent>
        {uploading ? (
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, py: 2 }}>
            <CircularProgress size={24} />
            <Typography variant="body2" color="text.secondary">
              Analyzing your photo and creating meal entry...
            </Typography>
          </Box>
        ) : (
          <>
            <input
              accept="image/*"
              type="file"
              onChange={handleChange}
              style={{ marginTop: '1rem' }}
              disabled={uploading}
            />
            {selectedImage && (
              <Typography variant="body2" sx={{ mt: 1 }}>
                Selected: {selectedImage.name}
              </Typography>
            )}
          </>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={uploading}>
          Cancel
        </Button>
        <Button 
          onClick={handleSubmit} 
          disabled={!selectedImage || uploading}
          startIcon={uploading ? <CircularProgress size={16} /> : undefined}
        >
          {uploading ? 'Processing...' : 'Submit'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
