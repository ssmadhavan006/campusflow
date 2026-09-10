import React from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Box, Container, Typography } from '@mui/material';
import { colors, spacing, type as type_ } from '../../theme/tokens';

interface AuthShellProps {
  title: string;
  subtitle: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

/**
 * The frame shared by sign-in and registration.
 *
 * There is no card. The template's light tile puts the headline directly on the
 * parchment canvas with air around it, and a bordered box floating in the middle of an
 * empty page would be exactly the decorative chrome it tells us to remove.
 */
export const AuthShell: React.FC<AuthShellProps> = ({ title, subtitle, children, footer }) => (
  <Box sx={{ minHeight: '100vh', bgcolor: 'background.default' }}>
    <Box
      sx={{
        height: 44,
        bgcolor: colors.surfaceBlack,
        color: colors.onDark,
        display: 'flex',
        alignItems: 'center',
      }}
    >
      <Container maxWidth="lg">
        <Typography
          component={RouterLink}
          to="/"
          sx={{ ...type_.captionStrong, color: colors.onDark, textDecoration: 'none' }}
        >
          CampusFlow
        </Typography>
      </Container>
    </Box>

    <Container
      maxWidth="sm"
      sx={{
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        minHeight: 'calc(100vh - 44px)',
        py: { xs: 6, md: `${spacing.section}px` },
      }}
    >
      <Box sx={{ mb: 5 }}>
        <Typography
          component="h1"
          sx={{
            ...type_.displayLg,
            fontSize: { xs: 34, sm: 40 },
            mb: 1.5,
          }}
        >
          {title}
        </Typography>
        <Typography sx={{ ...type_.lead, fontSize: { xs: 21, sm: 28 } }} color="text.secondary">
          {subtitle}
        </Typography>
      </Box>

      {children}

      {footer && <Box sx={{ mt: 4 }}>{footer}</Box>}
    </Container>
  </Box>
);
