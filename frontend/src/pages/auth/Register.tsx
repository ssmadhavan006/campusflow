import React, { useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { Box, TextField, Button, Typography, Alert, CircularProgress, Link } from '@mui/material';
import { AuthShell } from './AuthShell';
import { usePageMeta } from '../../hooks/usePageMeta';
import { type as type_ } from '../../theme/tokens';

export const Register: React.FC = () => {
  const { register, login } = useAuth();

  usePageMeta({ title: 'Create Account' });

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const passwordMismatch = confirmPassword.length > 0 && password !== confirmPassword;
  const passwordTooShort = password.length > 0 && password.length < 6;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    setLoading(true);
    try {
      await register({ email, passwordHash: password, name });
      // No navigate() here — PublicOnlyRoute (wrapping this page) redirects once `user`
      // lands in context from login(), and ProtectedRoute sends a profile-incomplete
      // account (which a freshly registered one always is) on to /complete-profile from
      // there. See PublicOnlyRoute's comment for why this page doesn't navigate itself.
      await login(email, password);
    } catch (err: any) {
      setError(err.response?.data?.message || err.message || 'Failed to create account.');
      setLoading(false);
    }
  };

  return (
    <AuthShell
      title="Create an account"
      subtitle="Use your college email so your department can find you."
      footer={
        <Typography sx={{ ...type_.caption }} color="text.secondary">
          Already registered?{' '}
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

      <Box component="form" onSubmit={handleSubmit}>
        <TextField
          fullWidth
          label="Full name"
          autoComplete="name"
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          disabled={loading}
          sx={{ mb: 2 }}
        />
        <TextField
          fullWidth
          type="email"
          label="College email address"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          disabled={loading}
          sx={{ mb: 2 }}
        />
        <TextField
          fullWidth
          type="password"
          label="Password"
          autoComplete="new-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={passwordTooShort}
          helperText={passwordTooShort ? 'Password must be at least 6 characters' : 'At least 6 characters'}
          disabled={loading}
          sx={{ mb: 2 }}
        />
        <TextField
          fullWidth
          type="password"
          label="Confirm password"
          autoComplete="new-password"
          required
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          error={passwordMismatch}
          helperText={passwordMismatch ? 'Passwords do not match' : ' '}
          disabled={loading}
          sx={{ mb: 3 }}
        />

        <Button
          type="submit"
          variant="contained"
          fullWidth
          size="large"
          disabled={loading || passwordMismatch || passwordTooShort || password.length === 0}
        >
          {loading ? <CircularProgress size={20} color="inherit" /> : 'Create account'}
        </Button>
      </Box>
    </AuthShell>
  );
};
