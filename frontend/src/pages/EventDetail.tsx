import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { api, getUploadUrl } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { usePageMeta } from '../hooks/usePageMeta';
import { Announcement, EventDetailData, RegistrationItem } from '../types/domain';
import { downloadProtectedFile } from '../utils/download';
import { getErrorMessage } from '../utils/errors';
import { formatCurrency, formatStatus, getEventStatusColor } from '../utils/format';
import { LoadingScreen } from '../components/common/LoadingScreen';
import { AnnouncementsList } from '../components/common/AnnouncementsList';
import {
  Box,
  Card,
  CardContent,
  Typography,
  Button,
  Grid,
  Alert,
  CircularProgress,
  Divider,
  Chip,
} from '@mui/material';
import {
  CalendarToday as CalendarIcon,
  Schedule as ClockIcon,
  Room as LocationIcon,
  Group as SeatingIcon,
  AttachMoney as FeeIcon,
  ArrowBack as BackIcon,
  Edit as EditIcon,
} from '@mui/icons-material';

export const EventDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [event, setEvent] = useState<EventDetailData | null>(null);
  const [myRegistration, setMyRegistration] = useState<RegistrationItem | null>(null);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [posterBroken, setPosterBroken] = useState(false);

  usePageMeta({
    title: event?.title,
    description: event?.description,
    og: event ? { title: event.title, description: event.description } : undefined,
    canonical: true,
  });

  const fetchEventDetails = useCallback(async () => {
    try {
      const eventRes = await api.get(`/events/${id}`);
      setEvent(eventRes.data.data.event);
      setPosterBroken(false);

      const [regsRes, annRes] = await Promise.all([
        user?.role === 'STUDENT'
          ? api.get('/registrations/me?limit=100')
          : Promise.resolve({ data: { data: { registrations: [] as RegistrationItem[] } } }),
        api.get(`/events/${id}/announcements`).catch(() => ({
          data: { data: { announcements: [] as Announcement[] } },
        })),
      ]);

      setAnnouncements(annRes.data.data.announcements || []);

      if (user?.role === 'STUDENT') {
        const regs: RegistrationItem[] = regsRes.data.data.registrations;
        const matched = regs.find((r) => r.eventId === id && r.status !== 'CANCELLED');
        setMyRegistration(matched || null);
      }
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to load event details.'));
    } finally {
      setLoading(false);
    }
  }, [id, user]);

  useEffect(() => {
    fetchEventDetails();
  }, [fetchEventDetails]);

  const handleRegister = async () => {
    setError(null);
    setSuccess(null);
    setActionLoading(true);

    try {
      const res = await api.post('/registrations', { eventId: id });
      const reg: RegistrationItem = res.data.data.registration;

      if (reg.status === 'WAITLISTED') {
        setSuccess('Event capacity reached! You have been placed on the waitlist.');
      } else if (event?.isPaid) {
        setSuccess('Seat reserved! Submit your payment reference from My Registrations to confirm your ticket.');
      } else {
        setSuccess('Registration successful! Your ticket is now active.');
      }

      await fetchEventDetails();
    } catch (err) {
      setError(getErrorMessage(err, 'Registration failed. Please try again.'));
    } finally {
      setActionLoading(false);
    }
  };

  if (loading) {
    return <LoadingScreen />;
  }

  if (!event) {
    return (
      <Box p={3}>
        <Alert severity="error">{error || 'Event not found.'}</Alert>
      </Box>
    );
  }

  const isOrganizer = event.organizerId === user?.id || user?.role === 'ADMIN';
  const isStudent = user?.role === 'STUDENT';
  const isWaitlisted = myRegistration?.status === 'WAITLISTED';
  const isActive = myRegistration?.status === 'ACTIVE';
  const isPending = myRegistration?.status === 'PENDING';

  return (
    <Box maxWidth={900} mx="auto">
      <Box mb={3} display="flex" alignItems="center" gap={1}>
        <Button startIcon={<BackIcon />} onClick={() => navigate(-1)} sx={{ color: 'text.secondary' }}>
          Back
        </Button>
      </Box>

      {error && <Alert severity="error" sx={{ mb: 3 }}>{error}</Alert>}
      {success && <Alert severity="success" sx={{ mb: 3 }}>{success}</Alert>}

      <Grid container spacing={4}>
        <Grid item xs={12} md={7}>
          <Box mb={3}>
            <Typography variant="caption" sx={{ textTransform: 'uppercase', fontWeight: 'bold', color: 'primary.main', letterSpacing: 1 }}>
              {event.club.name}
            </Typography>
            <Typography variant="h3" sx={{ fontWeight: 'bold', mt: 0.5, mb: 2, letterSpacing: '-0.02em' }}>
              {event.title}
            </Typography>

            <Box display="flex" gap={1} mb={3} flexWrap="wrap">
              <Chip label={formatStatus(event.status)} color={getEventStatusColor(event.status)} size="small" />
              {event.category && <Chip label={event.category} variant="outlined" size="small" />}
              {event.isPaid ? (
                <Chip label={`Paid: ${formatCurrency(event.price)}`} variant="outlined" size="small" />
              ) : (
                <Chip label="Free Event" variant="outlined" size="small" />
              )}
            </Box>
          </Box>

          {event.poster && !posterBroken && (
            <Box sx={{ width: '100%', mb: 4, borderRadius: 3, overflow: 'hidden', border: '1px solid', borderColor: 'divider' }}>
              <img
                src={getUploadUrl(event.poster)}
                alt={event.title}
                onError={() => setPosterBroken(true)}
                style={{ width: '100%', height: 'auto', display: 'block' }}
              />
            </Box>
          )}

          <Typography variant="h6" sx={{ mb: 1.5 }}>
            About Event
          </Typography>
          <Typography variant="body1" color="text.secondary" sx={{ whiteSpace: 'pre-line', lineHeight: 1.7, mb: 4 }}>
            {event.description}
          </Typography>

          <Divider sx={{ my: 4 }} />

          <Typography variant="h6" sx={{ mb: 2 }}>
            Announcements & Updates
          </Typography>
          <AnnouncementsList
            announcements={announcements}
            emptyText="No announcements have been posted for this event yet."
          />
        </Grid>

        <Grid item xs={12} md={5}>
          <Card sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 3, position: 'sticky', top: 90 }}>
            <CardContent sx={{ p: 3 }}>
              <Typography variant="h6" sx={{ fontWeight: 'bold', mb: 3 }}>
                Event Logistical Info
              </Typography>

              <Box display="flex" flexDirection="column" gap={2.5}>
                <Box display="flex" alignItems="center" gap={2}>
                  <CalendarIcon color="action" />
                  <Box>
                    <Typography variant="caption" color="text.secondary" display="block">Date & Time</Typography>
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>
                      {new Date(event.date).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}
                    </Typography>
                    {event.registrationDeadline && (
                      <Typography variant="caption" color="text.secondary" display="block">
                        Register by {new Date(event.registrationDeadline).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}
                      </Typography>
                    )}
                  </Box>
                </Box>

                <Box display="flex" alignItems="center" gap={2}>
                  <ClockIcon color="action" />
                  <Box>
                    <Typography variant="caption" color="text.secondary" display="block">Duration</Typography>
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>{event.duration} minutes</Typography>
                  </Box>
                </Box>

                <Box display="flex" alignItems="center" gap={2}>
                  <LocationIcon color="action" />
                  <Box>
                    <Typography variant="caption" color="text.secondary" display="block">Location</Typography>
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>{event.location}</Typography>
                  </Box>
                </Box>

                <Box display="flex" alignItems="center" gap={2}>
                  <SeatingIcon color="action" />
                  <Box>
                    <Typography variant="caption" color="text.secondary" display="block">Seating Availability</Typography>
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>
                      {event.remainingSeats} / {event.capacity} seats remaining
                    </Typography>
                  </Box>
                </Box>

                <Box display="flex" alignItems="center" gap={2}>
                  <FeeIcon color="action" />
                  <Box>
                    <Typography variant="caption" color="text.secondary" display="block">Registration Fee</Typography>
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>
                      {event.isPaid ? formatCurrency(event.price) : 'Free'}
                    </Typography>
                  </Box>
                </Box>
              </Box>

              <Divider sx={{ my: 3 }} />

              <Box display="flex" flexDirection="column" gap={2}>
                {isStudent && (
                  <>
                    {myRegistration ? (
                      <Box>
                        <Alert
                          severity={isActive ? 'success' : isWaitlisted ? 'warning' : 'info'}
                          sx={{ mb: 2 }}
                        >
                          Status: <strong>{formatStatus(myRegistration.status)}</strong>
                          {isPending && ' — Payment approval pending.'}
                          {isWaitlisted && ' — Placed in queue.'}
                        </Alert>
                        <Button
                          fullWidth
                          variant="contained"
                          component={Link}
                          to="/student-registrations"
                          size="large"
                        >
                          View Ticket Details
                        </Button>
                      </Box>
                    ) : (
                      <Button
                        fullWidth
                        variant="contained"
                        onClick={handleRegister}
                        disabled={
                          actionLoading ||
                          event.status !== 'APPROVED' ||
                          Boolean(event.registrationDeadline && new Date(event.registrationDeadline).getTime() <= Date.now())
                        }
                        size="large"
                      >
                        {actionLoading ? (
                          <CircularProgress size={24} color="inherit" />
                        ) : event.registrationDeadline && new Date(event.registrationDeadline).getTime() <= Date.now() ? (
                          'Registration Closed'
                        ) : event.remainingSeats > 0 ? (
                          event.isPaid ? 'Pay and Register' : 'Register Now'
                        ) : (
                          'Join Waitlist'
                        )}
                      </Button>
                    )}
                  </>
                )}

                <Button
                  fullWidth
                  variant="outlined"
                  startIcon={<CalendarIcon />}
                  onClick={() =>
                    downloadProtectedFile(
                      `/events/${event.id}/ics`,
                      `${event.title.replace(/\s+/g, '_')}.ics`
                    ).catch((err) => setError(getErrorMessage(err, 'Failed to download calendar invite.')))
                  }
                >
                  Add to Calendar (.ics)
                </Button>

                {isOrganizer && (
                  <Button
                    fullWidth
                    variant="outlined"
                    startIcon={<EditIcon />}
                    onClick={() => navigate(`/organizer/events/${event.id}`)}
                    size="large"
                  >
                    Manage Event
                  </Button>
                )}

                {!isStudent && !isOrganizer && (
                  <Typography variant="body2" color="text.secondary" align="center">
                    Logged in as <strong>{user?.role}</strong>
                  </Typography>
                )}
              </Box>
            </CardContent>
          </Card>
        </Grid>
      </Grid>
    </Box>
  );
};
