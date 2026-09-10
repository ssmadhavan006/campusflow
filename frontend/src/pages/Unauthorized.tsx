import React from 'react';
import { Box, Typography, Button } from '@mui/material';
import { useNavigate } from 'react-router-dom';
import { usePageMeta } from '../hooks/usePageMeta';

export const Unauthorized: React.FC = () => {
  const navigate = useNavigate();
  usePageMeta({ title: 'Access Denied' });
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
        403 - Forbidden
      </Typography>
      <Typography variant="body1" color="text.secondary" sx={{ mb: 4, maxWidth: 500 }}>
        You do not have the required permissions to access this page. Please contact your administrator if you believe this is an error.
      </Typography>
      <Button variant="contained" color="primary" onClick={() => navigate(-1)}>
        Go Back
      </Button>
    </Box>
  );
};
