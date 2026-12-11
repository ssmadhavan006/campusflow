import React from 'react';
import { Box, Button, Typography } from '@mui/material';

interface PaginationBarProps {
  page: number;
  total: number;
  limit: number;
  onPageChange: (nextPage: number) => void;
  previousLabel?: string;
  nextLabel?: string;
}

export const PaginationBar: React.FC<PaginationBarProps> = ({
  page,
  total,
  limit,
  onPageChange,
  previousLabel = 'Previous',
  nextLabel = 'Next',
}) => {
  if (total <= limit) return null;
  const totalPages = Math.ceil(total / limit);

  return (
    <Box display="flex" justifyContent="center" mt={3} mb={2} gap={1}>
      <Button variant="outlined" disabled={page <= 1} onClick={() => onPageChange(page - 1)}>
        {previousLabel}
      </Button>
      <Box display="flex" alignItems="center" px={2}>
        <Typography variant="body2" sx={{ fontWeight: 'bold' }}>
          Page {page} of {totalPages}
        </Typography>
      </Box>
      <Button variant="outlined" disabled={page >= totalPages} onClick={() => onPageChange(page + 1)}>
        {nextLabel}
      </Button>
    </Box>
  );
};
