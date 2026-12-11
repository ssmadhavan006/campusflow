import React, { useState, useEffect, useRef } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import {
  Box,
  Typography,
  Alert,
  CircularProgress,
  TextField,
  Button,
  Divider,
  Link,
} from '@mui/material';
import { AuthShell } from './AuthShell';
import { usePageMeta } from '../../hooks/usePageMeta';
import { type as type_ } from '../../theme/tokens';
import { getErrorMessage } from '../../utils/errors';

interface GoogleCredentialResponse {
  credential: string;
}

interface GoogleIdentityApi {
  accounts: {
    id: {
      initialize: (config: {
        client_id: string;
        callback: (response: GoogleCredentialResponse) => void;
      }) => void;
      renderButton: (
        parent: HTMLElement | null,
        options: { theme: string; size: string; width: string; shape: string }
      ) => void;
    };
  };
}

declare global {
  interface Window {
    google?: GoogleIdentityApi;
  }
}

export const Login: React.FC = () => {
  const { googleLogin, login } = useAuth();

  usePageMeta({ title: 'Sign In' });

  const [error, setError] = useState<string | null>(null);
  const [googleLoading, setGoogleLoading] = useState(false);
  // Google sign-in is optional; when unconfigured or blocked, password login still works.
  const [googleAvailable, setGoogleAvailable] = useState(true);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // PublicOnlyRoute owns post-login navigation; keep callback ref stable so GSI initializes once.
  const handleGoogleCallbackRef = useRef<(response: GoogleCredentialResponse) => void>();
  handleGoogleCallbackRef.current = async (response: GoogleCredentialResponse) => {
    setError(null);
    setGoogleLoading(true);
    try {
      await googleLogin(response.credential);
    } catch (err) {
      setError(getErrorMessage(err, 'Authentication failed.'));
      setGoogleLoading(false);
    }
  };

  const handlePasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login(email, password);
    } catch (err) {
      setError(getErrorMessage(err, 'Invalid email or password.'));
      setSubmitting(false);
    }
  };

  useEffect(() => {
    const clientId = (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined)?.trim();
    if (!clientId || clientId.startsWith('your_')) {
      setGoogleAvailable(false);
      return;
    }

    const initialize = () => {
      window.google?.accounts.id.initialize({
        client_id: clientId,
        callback: (response) => handleGoogleCallbackRef.current?.(response),
      });
      window.google?.accounts.id.renderButton(document.getElementById('google-signin-button'), {
        theme: 'outline',
        size: 'large',
        width: '100%',
        shape: 'pill',
      });
    };

    if (window.google) {
      initialize();
      return;
    }

    // GSI script loads async in index.html; poll briefly then hide the button if unavailable.
    let attempts = 0;
    const timer = setInterval(() => {
      attempts += 1;
      if (window.google) {
        initialize();
        clearInterval(timer);
      } else if (attempts >= 50) {
        clearInterval(timer);
        setGoogleAvailable(false);
      }
    }, 100);

    return () => clearInterval(timer);
  }, []);

  return (
    <AuthShell
      title="Sign in"
      subtitle="Register for department events, carry your ticket, collect your OD letter."
      footer={
        <Typography sx={{ ...type_.caption }} color="text.secondary">
          New here?{' '}
          <Link component={RouterLink} to="/register">
            Create an account
          </Link>
        </Typography>
      }
    >
      {error && (
        <Alert severity="error" sx={{ mb: 3 }}>
          {error}
        </Alert>
      )}

      <Box component="form" onSubmit={handlePasswordLogin}>
        <TextField
          fullWidth
          type="email"
          label="Email address"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          disabled={submitting}
          sx={{ mb: 2 }}
        />
        <TextField
          fullWidth
          type="password"
          label="Password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          disabled={submitting}
          sx={{ mb: 1.5 }}
        />
        <Box sx={{ display: 'flex', justifyContent: 'flex-end', mb: 2.5 }}>
          <Link component={RouterLink} to="/forgot-password" sx={{ ...type_.caption }}>
            Forgot password?
          </Link>
        </Box>
        <Button type="submit" variant="contained" fullWidth size="large" disabled={submitting}>
          {submitting ? <CircularProgress size={20} color="inherit" /> : 'Sign in'}
        </Button>
      </Box>

      {googleAvailable && (
        <>
          <Divider sx={{ my: 4 }}>
            <Typography sx={{ ...type_.finePrint }} color="text.secondary">
              or
            </Typography>
          </Divider>

          <Box sx={{ display: 'flex', justifyContent: 'center', minHeight: 44 }}>
            {googleLoading ? (
              <CircularProgress size={24} />
            ) : (
              <Box id="google-signin-button" sx={{ width: '100%' }} />
            )}
          </Box>
        </>
      )}
    </AuthShell>
  );
};
