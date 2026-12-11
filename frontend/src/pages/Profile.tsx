import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { usePageMeta } from '../hooks/usePageMeta';
import { getErrorMessage } from '../utils/errors';
import {
  Box,
  Card,
  CardContent,
  Typography,
  TextField,
  Button,
  Grid,
  Alert,
  CircularProgress,
  Divider,
  Switch,
  FormControlLabel,
} from '@mui/material';
import { Person as ProfileIcon } from '@mui/icons-material';

export const Profile: React.FC = () => {
  const { user, updateProfile, changePassword } = useAuth();
  usePageMeta({ title: 'Profile' });
  const [name, setName] = useState(user?.name || '');
  const [rollNumber, setRollNumber] = useState(user?.rollNumber || '');
  const [department, setDepartment] = useState(user?.department || '');
  const [classVal, setClassVal] = useState(user?.class || '');
  const [section, setSection] = useState(user?.section || '');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [emailNotifications, setEmailNotifications] = useState(user?.emailNotificationsEnabled ?? true);
  const [emailNotifSaving, setEmailNotifSaving] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [pwLoading, setPwLoading] = useState(false);
  const [pwError, setPwError] = useState<string | null>(null);
  const [pwSuccess, setPwSuccess] = useState<string | null>(null);

  const handleToggleEmailNotifications = async () => {
    const next = !emailNotifications;
    setEmailNotifications(next);
    setEmailNotifSaving(true);
    setError(null);
    try {
      await updateProfile({ emailNotificationsEnabled: next });
    } catch (err) {
      setEmailNotifications(!next);
      setError(getErrorMessage(err, 'Failed to update email notification preference.'));
    } finally {
      setEmailNotifSaving(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setLoading(true);

    try {
      await updateProfile({
        name,
        rollNumber: user?.role === 'STUDENT' ? rollNumber : undefined,
        department: department || undefined,
        class: user?.role === 'STUDENT' ? classVal : undefined,
        section: user?.role === 'STUDENT' ? section : undefined,
      });
      setSuccess('Profile details successfully updated!');
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to update profile.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Box maxWidth={600} mx="auto">
      <Box mb={4}>
        <Typography variant="h4" sx={{ fontWeight: 'bold', mb: 1 }}>
          My Account Profile
        </Typography>
        <Typography variant="body2" color="text.secondary">
          Manage your personal details. Students must enter correct roll numbers to generate On-Duty letters.
        </Typography>
      </Box>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {success && <Alert severity="success" sx={{ mb: 2 }}>{success}</Alert>}

      <Card>
        <CardContent sx={{ p: 4 }}>
          <Box display="flex" alignItems="center" gap={2} mb={3}>
            <Box
              sx={{
                width: 60,
                height: 60,
                borderRadius: '50%',
                bgcolor: 'primary.main',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'primary.contrastText',
              }}
            >
              <ProfileIcon sx={{ fontSize: 35 }} />
            </Box>
            <Box>
              <Typography variant="h5" sx={{ fontWeight: 'bold' }}>{user?.name}</Typography>
              <Typography variant="body2" color="text.secondary">{user?.email}</Typography>
            </Box>
          </Box>
          <Divider sx={{ mb: 4 }} />

          <form onSubmit={handleSubmit}>
            <Grid container spacing={2}>
              <Grid item xs={12}>
                <TextField
                  fullWidth
                  label="Email (Not editable)"
                  variant="outlined"
                  disabled
                  value={user?.email || ''}
                />
              </Grid>
              <Grid item xs={12}>
                <TextField
                  fullWidth
                  label="System Role (Not editable)"
                  variant="outlined"
                  disabled
                  value={user?.role || ''}
                />
              </Grid>
              <Grid item xs={12}>
                <TextField
                  fullWidth
                  label="Full Name"
                  variant="outlined"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  disabled={loading}
                />
              </Grid>

              {user?.role === 'STUDENT' && (
                <>
                  <Grid item xs={12}>
                    <TextField
                      fullWidth
                      label="Student Roll Number"
                      variant="outlined"
                      required
                      value={rollNumber}
                      onChange={(e) => setRollNumber(e.target.value)}
                      disabled={loading}
                    />
                  </Grid>
                  <Grid item xs={12} sm={6}>
                    <TextField
                      fullWidth
                      label="Class"
                      variant="outlined"
                      value={classVal}
                      onChange={(e) => setClassVal(e.target.value)}
                      disabled={loading}
                      placeholder="e.g. CSE-A"
                    />
                  </Grid>
                  <Grid item xs={12} sm={6}>
                    <TextField
                      fullWidth
                      label="Section"
                      variant="outlined"
                      value={section}
                      onChange={(e) => setSection(e.target.value)}
                      disabled={loading}
                      placeholder="e.g. A"
                    />
                  </Grid>
                </>
              )}

              <Grid item xs={12}>
                <TextField
                  fullWidth
                  label="Department"
                  variant="outlined"
                  placeholder="e.g. Mechanical Engineering"
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  disabled={loading}
                />
              </Grid>
              <Grid item xs={12}>
                <FormControlLabel
                  control={
                    <Switch
                      checked={emailNotifications}
                      onChange={handleToggleEmailNotifications}
                      disabled={emailNotifSaving}
                    />
                  }
                  label="Email me about registration, payment, waitlist, and OD updates"
                />
              </Grid>
            </Grid>

            <Button
              type="submit"
              fullWidth
              variant="contained"
              color="primary"
              size="large"
              sx={{ mt: 4 }}
              disabled={loading}
            >
              {loading ? <CircularProgress size={24} color="inherit" /> : 'Save Changes'}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card sx={{ mt: 4 }}>
        <CardContent sx={{ p: 4 }}>
          <Typography variant="h6" sx={{ mb: 0.75 }}>
            Change Password
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
            Updating your password signs out your other active sessions. Google-only accounts without a prior password can set one from Forgot password.
          </Typography>

          {pwError && <Alert severity="error" sx={{ mb: 2 }}>{pwError}</Alert>}
          {pwSuccess && <Alert severity="success" sx={{ mb: 2 }}>{pwSuccess}</Alert>}

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setPwError(null);
              setPwSuccess(null);
              if (newPassword.length < 6) {
                setPwError('New password must be at least 6 characters.');
                return;
              }
              if (newPassword !== confirmNewPassword) {
                setPwError('New passwords do not match.');
                return;
              }
              setPwLoading(true);
              try {
                await changePassword(currentPassword, newPassword);
                setCurrentPassword('');
                setNewPassword('');
                setConfirmNewPassword('');
                setPwSuccess('Password updated. Other sessions have been signed out.');
              } catch (err) {
                setPwError(getErrorMessage(err, 'Failed to change password.'));
              } finally {
                setPwLoading(false);
              }
            }}
          >
            <Grid container spacing={2}>
              <Grid item xs={12}>
                <TextField
                  fullWidth
                  type="password"
                  label="Current Password"
                  autoComplete="current-password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  disabled={pwLoading}
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField
                  fullWidth
                  type="password"
                  label="New Password"
                  autoComplete="new-password"
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  disabled={pwLoading}
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField
                  fullWidth
                  type="password"
                  label="Confirm New Password"
                  autoComplete="new-password"
                  required
                  value={confirmNewPassword}
                  onChange={(e) => setConfirmNewPassword(e.target.value)}
                  disabled={pwLoading}
                />
              </Grid>
            </Grid>
            <Button
              type="submit"
              variant="outlined"
              sx={{ mt: 3 }}
              disabled={pwLoading}
            >
              {pwLoading ? <CircularProgress size={20} /> : 'Update Password'}
            </Button>
          </form>
        </CardContent>
      </Card>
    </Box>
  );
};
