import React from 'react';
import { Box, Container, Typography } from '@mui/material';
import { spacing, type as type_ } from '../../theme/tokens';
import { GlobalNavBar } from '../../components/common/GlobalNavBar';

interface AuthShellProps {
  title: string;
  subtitle: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

/**
 * Shared auth frame: places the headline directly on the parchment canvas
 * without card chrome, per the template.
 */
export const AuthShell: React.FC<AuthShellProps> = ({ title, subtitle, children, footer }) => (
  <Box sx={{ minHeight: '100vh', bgcolor: 'background.default' }}>
    <GlobalNavBar position="static" maxWidth="lg" />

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
