import React from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Box, Container, Typography } from '@mui/material';
import { Breakpoint } from '@mui/system';
import { colors, navHeights, type as type_ } from '../../theme/tokens';

interface GlobalNavBarProps {
  brandTo?: string;
  maxWidth?: Breakpoint;
  position?: 'fixed' | 'sticky' | 'static';
  zIndex?: number | ((theme: { zIndex: { appBar: number } }) => number);
  leftSlot?: React.ReactNode;
  rightSlot?: React.ReactNode;
}

export const GlobalNavBar: React.FC<GlobalNavBarProps> = ({
  brandTo = '/',
  maxWidth = 'lg',
  position = 'sticky',
  zIndex = 10,
  leftSlot,
  rightSlot,
}) => (
  <Box
    component="header"
    sx={{
      position,
      top: 0,
      left: 0,
      right: 0,
      zIndex,
      height: navHeights.global,
      bgcolor: colors.surfaceBlack,
      color: colors.onDark,
      display: 'flex',
      alignItems: 'center',
    }}
  >
    <Container maxWidth={maxWidth} sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
      {leftSlot}
      <Typography
        component={RouterLink}
        to={brandTo}
        sx={{
          ...type_.captionStrong,
          color: colors.onDark,
          textDecoration: 'none',
          letterSpacing: '-0.02em',
        }}
      >
        CampusFlow
      </Typography>
      <Box sx={{ flexGrow: 1 }} />
      {rightSlot}
    </Container>
  </Box>
);
