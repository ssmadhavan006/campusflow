import React from 'react';
import { Box, CircularProgress } from '@mui/material';

interface LoadingScreenProps {
  fullPage?: boolean;
  size?: number;
}

export const LoadingScreen: React.FC<LoadingScreenProps> = ({ fullPage = false, size }) => (
  <Box
    sx={{
      display: 'flex',
      justifyContent: 'center',
      alignItems: 'center',
      minHeight: fullPage ? '100vh' : '50vh',
      ...(fullPage ? { bgcolor: 'background.default' } : {}),
    }}
  >
    <CircularProgress size={size ?? (fullPage ? 50 : 32)} />
  </Box>
);
