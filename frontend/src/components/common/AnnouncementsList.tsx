import React from 'react';
import { Box, Card, Typography } from '@mui/material';
import { Announcement } from '../../types/domain';

interface AnnouncementsListProps {
  announcements: Announcement[];
  emptyText: string;
  maxHeight?: number;
}

export const AnnouncementsList: React.FC<AnnouncementsListProps> = ({
  announcements,
  emptyText,
  maxHeight,
}) => {
  if (announcements.length === 0) {
    return (
      <Typography variant="body2" color="text.secondary">
        {emptyText}
      </Typography>
    );
  }

  return (
    <Box
      display="flex"
      flexDirection="column"
      gap={2}
      sx={maxHeight ? { maxHeight, overflowY: 'auto' } : undefined}
    >
      {announcements.map((ann) => (
        <Card key={ann.id} variant="outlined" sx={{ borderRadius: 2, p: 2, bgcolor: 'action.hover' }}>
          <Typography variant="caption" color="text.secondary" display="block" sx={{ mb: 0.75 }}>
            Posted on {new Date(ann.createdAt).toLocaleString()}
          </Typography>
          <Typography variant="body2" sx={{ whiteSpace: 'pre-line' }}>
            {ann.content}
          </Typography>
        </Card>
      ))}
    </Box>
  );
};
