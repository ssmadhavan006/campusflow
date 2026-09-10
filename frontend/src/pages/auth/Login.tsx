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

declare global {
  interface Window {
    google: any;
  }
}

export const Login: React.FC = () => {
  const { googleLogin, login } = useAuth();

  usePageMeta({ title: 'Sign In' });

  const [error, setError] = useState<string | null>(null);
  const [googleLoading, setGoogleLoading] = useState(false);
  /** Google sign-in is optional. When it isn't configured or can't load, the form
   *  alone must still work — so this only hides the button, it never blocks the page. */
  const [googleAvailable, setGoogleAvailable] = useState(true);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Neither callback below navigates on success. PublicOnlyRoute (wrapping this page)
  // is the sole place that redirects once `user` lands in context — see its comment for
  // why: two places reacting to the same auth-state update by both calling navigate()
  // raced and could land on the wrong route. A new Google user needing to complete
  // their profile is caught by ProtectedRoute the moment that redirect lands them on
  // any protected page, so no special-casing is needed here either. On failure,
  // `submitting`/`googleLoading` reset so the form is usable again; on success they
  // deliberately stay true so the form doesn't flash back to idle right before the
  // redirect unmounts it.

  // The Google callback closes over googleLogin; a ref keeps the identity stable so the
  // effect below doesn't need to re-register the button.
  const handleGoogleCallbackRef = useRef<(response: any) => void>();
  handleGoogleCallbackRef.current = async (response: any) => {
    setError(null);
    setGoogleLoading(true);
    try {
      await googleLogin(response.credential);
    } catch (err: any) {
      setError(err.response?.data?.message || err.message || 'Authentication failed.');
      setGoogleLoading(false);
    }
  };

  const handlePasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login(email, password);
    } catch (err: any) {
      setError(err.response?.data?.message || err.message || 'Invalid email or password.');
      setSubmitting(false);
    }
  };

  useEffect(() => {
    const clientId = (import.meta as any).env.VITE_GOOGLE_CLIENT_ID;
    if (!clientId) {
      setGoogleAvailable(false);
      return;
    }

    const initialize = () => {
      window.google.accounts.id.initialize({
        client_id: clientId,
        callback: (response: any) => handleGoogleCallbackRef.current?.(response),
      });
      window.google.accounts.id.renderButton(document.getElementById('google-signin-button'), {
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

    // The GSI script is loaded async in index.html; poll briefly, then give up
    // quietly rather than showing an error for a feature the user may not need.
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
          sx={{ mb: 3 }}
        />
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
