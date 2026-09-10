import React from 'react';
import { Box, Typography, Button } from '@mui/material';
import { useNavigate } from 'react-router-dom';
import { usePageMeta } from '../hooks/usePageMeta';

export const NotFound: React.FC = () => {
  const navigate = useNavigate();
  usePageMeta({ title: 'Page Not Found' });
  return (
    <Box
      display="flex"
      flexDirection="column"
      justifyContent="center"
      alignItems="center"
      minHeight="80vh"
      textAlign="center"
      p={3}
    >
      <Typography variant="h2" color="secondary" gutterBottom sx={{ fontWeight: 'bold' }}>
        404 - Page Not Found
      </Typography>
      <Typography variant="body1" color="text.secondary" sx={{ mb: 4, maxWidth: 500 }}>
        The page you're looking for doesn't exist or may have been moved. Double-check the
        link, or head back to the homepage.
      </Typography>
      <Button variant="contained" color="primary" onClick={() => navigate('/')}>
        Go to CampusFlow
      </Button>
    </Box>
  );
};
