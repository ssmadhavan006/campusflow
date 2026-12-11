import React, { useEffect, useState } from 'react';
import { Link as RouterLink, Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { usePageMeta } from '../hooks/usePageMeta';
import { publicApi } from '../services/api';
import { PublicEventSummary } from '../types/domain';
import { getErrorMessage } from '../utils/errors';
import { formatCurrency, formatStatus, getEventStatusColor } from '../utils/format';
import { getDefaultDashboardPath } from '../utils/permissions';
import { GlobalNavBar } from '../components/common/GlobalNavBar';
import { LoadingScreen } from '../components/common/LoadingScreen';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Container,
  Divider,
  Grid,
  Link,
  TextField,
  Typography,
} from '@mui/material';
import { spacing, type as type_ } from '../theme/tokens';

export const LandingPage: React.FC = () => {
  const { user, loading: authLoading, login } = useAuth();
  const navigate = useNavigate();
  const clientId = (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined)?.trim();
  const [googleReady, setGoogleReady] = useState(false);

  useEffect(() => {
    if (!clientId || clientId.startsWith('your_')) {
      setGoogleReady(false);
      return;
    }
    if (window.google) {
      setGoogleReady(true);
      return;
    }
    let attempts = 0;
    const timer = setInterval(() => {
      attempts += 1;
      if (window.google) {
        setGoogleReady(true);
        clearInterval(timer);
      } else if (attempts >= 50) {
        clearInterval(timer);
        setGoogleReady(false);
      }
    }, 100);
    return () => clearInterval(timer);
  }, [clientId]);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [verificationId, setVerificationId] = useState('');
  const [events, setEvents] = useState<PublicEventSummary[]>([]);
  const [eventsLoading, setEventsLoading] = useState(true);
  const [eventsError, setEventsError] = useState<string | null>(null);

  usePageMeta({
    title: 'Campus Portal',
    description:
      'Sign in to register for department events, manage gate check-in, and verify On-Duty certificates.',
    og: { title: 'CampusFlow — Campus Event & On-Duty Portal' },
    canonical: true,
  });

  useEffect(() => {
    if (user) return;
    let cancelled = false;
    publicApi
      .get('/events/public')
      .then((res) => {
        if (!cancelled) setEvents(res.data.data.events || []);
      })
      .catch((err) => {
        if (!cancelled) setEventsError(getErrorMessage(err, 'Unable to load upcoming events.'));
      })
      .finally(() => {
        if (!cancelled) setEventsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  if (authLoading) {
    return <LoadingScreen size={28} />;
  }

  if (user) {
    return <Navigate to={getDefaultDashboardPath(user.role)} replace />;
  }

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setSubmitting(true);
    try {
      await login(email, password);
    } catch (err) {
      setLoginError(getErrorMessage(err, 'Invalid email or password.'));
      setSubmitting(false);
    }
  };

  const handleVerifySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const id = verificationId.trim();
    if (!id) return;
    navigate(`/verify/${encodeURIComponent(id)}`);
  };

  return (
    <Box sx={{ minHeight: '100vh', bgcolor: 'background.default', display: 'flex', flexDirection: 'column' }}>
      <GlobalNavBar
        position="sticky"
        maxWidth="lg"
        rightSlot={
          <Box sx={{ display: 'flex', gap: 2, alignItems: 'center' }}>
            <Link
              component={RouterLink}
              to="/login"
              sx={{ ...type_.navLink, color: 'common.white', textDecoration: 'none' }}
            >
              Sign in
            </Link>
            <Link
              component={RouterLink}
              to="/register"
              sx={{ ...type_.navLink, color: 'common.white', textDecoration: 'none' }}
            >
              Register
            </Link>
          </Box>
        }
      />

      <Container maxWidth="lg" sx={{ py: { xs: 4, md: `${spacing.section}px` }, flexGrow: 1 }}>
        <Box sx={{ mb: 5, maxWidth: 680 }}>
          <Typography component="h1" sx={{ ...type_.displayLg, fontSize: { xs: 28, md: 40 }, mb: 1.5 }}>
            Campus event registration and On-Duty portal
          </Typography>
          <Typography sx={{ ...type_.body }} color="text.secondary">
            Sign in with your college account to register, view QR tickets, scan at the venue gate, or issue On-Duty certificates.
          </Typography>
        </Box>

        <Grid container spacing={4} alignItems="flex-start">
          <Grid item xs={12} md={5}>
            <Card>
              <CardContent sx={{ p: 3.5 }}>
                <Typography component="h2" sx={{ ...type_.tagline, mb: 0.75 }}>
                  Sign in
                </Typography>
                <Typography sx={{ ...type_.caption }} color="text.secondary" mb={3}>
                  {googleReady
                    ? 'Use your campus email and password, or continue on the full sign-in page for Google login.'
                    : 'Sign in with your campus email and password.'}
                </Typography>

                {loginError && (
                  <Alert severity="error" sx={{ mb: 2.5 }}>
                    {loginError}
                  </Alert>
                )}

                <Box component="form" onSubmit={handleSignIn}>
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

                <Box sx={{ mt: 2.5, display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 1 }}>
                  <Link component={RouterLink} to="/register" sx={{ ...type_.caption }}>
                    Create student account
                  </Link>
                  {googleReady && (
                    <Link component={RouterLink} to="/login" sx={{ ...type_.caption }}>
                      Google sign-in
                    </Link>
                  )}
                </Box>

                <Divider sx={{ my: 3 }} />

                <Typography component="h3" sx={{ ...type_.captionStrong, mb: 1 }}>
                  Verify a printed On-Duty letter
                </Typography>
                <Box component="form" onSubmit={handleVerifySubmit} sx={{ display: 'flex', gap: 1 }}>
                  <TextField
                    size="small"
                    fullWidth
                    placeholder="Verification ID"
                    value={verificationId}
                    onChange={(e) => setVerificationId(e.target.value)}
                    inputProps={{ 'aria-label': 'Verification ID' }}
                  />
                  <Button type="submit" variant="outlined" size="small" disabled={!verificationId.trim()}>
                    Verify
                  </Button>
                </Box>
              </CardContent>
            </Card>
          </Grid>

          <Grid item xs={12} md={7}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', mb: 2 }}>
              <Typography component="h2" sx={{ ...type_.tagline }}>
                Upcoming public events
              </Typography>
              <Typography sx={{ ...type_.caption }} color="text.secondary">
                Sign in to register
              </Typography>
            </Box>

            {eventsLoading ? (
              <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}>
                <CircularProgress size={28} />
              </Box>
            ) : eventsError ? (
              <Alert severity="error">{eventsError}</Alert>
            ) : events.length === 0 ? (
              <Card>
                <CardContent sx={{ p: 4, textAlign: 'center' }}>
                  <Typography sx={{ ...type_.body }} color="text.secondary">
                    No upcoming public events are open right now.
                  </Typography>
                </CardContent>
              </Card>
            ) : (
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                {events.map((ev) => (
                  <Card key={ev.id}>
                    <CardContent sx={{ p: 3 }}>
                      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 2, mb: 1 }}>
                        <Box>
                          <Typography sx={{ ...type_.captionStrong }} color="primary.main">
                            {ev.club.name}
                            {ev.club.department ? ` · ${ev.club.department}` : ''}
                          </Typography>
                          <Typography component="h3" sx={{ ...type_.bodyStrong, mt: 0.25 }}>
                            {ev.title}
                          </Typography>
                        </Box>
                        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                          {ev.category && <Chip label={ev.category} size="small" variant="outlined" />}
                          <Chip label={formatStatus(ev.status)} size="small" color={getEventStatusColor(ev.status)} />
                        </Box>
                      </Box>

                      <Typography sx={{ ...type_.caption }} color="text.secondary">
                        {new Date(ev.date).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })} · {ev.duration} mins · {ev.location}
                      </Typography>

                      <Box sx={{ mt: 1.5, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1 }}>
                        <Typography sx={{ ...type_.caption }} color="text.secondary">
                          {ev.remainingSeats} / {ev.capacity} seats left · {ev.isPaid ? formatCurrency(ev.price) : 'Free'}
                        </Typography>
                        <Button component={RouterLink} to="/login" size="small" variant="outlined">
                          Sign in to register
                        </Button>
                      </Box>
                    </CardContent>
                  </Card>
                ))}
              </Box>
            )}
          </Grid>
        </Grid>
      </Container>

      <Box component="footer" sx={{ borderTop: '1px solid', borderColor: 'divider', py: 3 }}>
        <Container maxWidth="lg" sx={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 2 }}>
          <Typography sx={{ ...type_.finePrint }} color="text.secondary">
            © {new Date().getFullYear()} CampusFlow
          </Typography>
          <Box sx={{ display: 'flex', gap: 3 }}>
            <Link component={RouterLink} to="/login" sx={{ ...type_.finePrint }}>
              Sign in
            </Link>
            <Link component={RouterLink} to="/register" sx={{ ...type_.finePrint }}>
              Create account
            </Link>
          </Box>
        </Container>
      </Box>
    </Box>
  );
};
