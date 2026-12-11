import React, { useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Alert, Box, Button, CircularProgress, Link, TextField, Typography } from '@mui/material';
import { api } from '../../services/api';
import { usePageMeta } from '../../hooks/usePageMeta';
import { getErrorMessage } from '../../utils/errors';
import { type as type_ } from '../../theme/tokens';
import { AuthShell } from './AuthShell';

export const ForgotPassword: React.FC = () => {
  usePageMeta({ title: 'Forgot Password' });
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentMessage, setSentMessage] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await api.post('/auth/forgot-password', { email });
      setSentMessage(
        res.data?.message || 'If an account matches that email, a password reset link has been sent.'
      );
    } catch (err) {
      setError(getErrorMessage(err, 'Unable to request password reset.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      title="Reset password"
      subtitle="Enter your campus email to receive a 30-minute reset link."
      footer={
        <Typography sx={{ ...type_.caption }} color="text.secondary">
          Remembered your password?{' '}
          <Link component={RouterLink} to="/login">
            Sign in
          </Link>
        </Typography>
      }
    >
      {error && (
        <Alert severity="error" sx={{ mb: 3 }}>
          {error}
        </Alert>
      )}
      {sentMessage ? (
        <Alert severity="success">{sentMessage}</Alert>
      ) : (
        <Box component="form" onSubmit={handleSubmit}>
          <TextField
            fullWidth
            type="email"
            label="Email address"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            disabled={loading}
            sx={{ mb: 3 }}
          />
          <Button type="submit" variant="contained" fullWidth size="large" disabled={loading}>
            {loading ? <CircularProgress size={20} color="inherit" /> : 'Send reset link'}
          </Button>
        </Box>
      )}
    </AuthShell>
  );
};
