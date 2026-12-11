import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { api, getUploadUrl } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { usePageMeta } from '../hooks/usePageMeta';
import { useThemeMode } from '../context/ThemeModeContext';
import { EventSummary, RegistrationItem } from '../types/domain';
import { getErrorMessage } from '../utils/errors';
import {
  formatCurrency,
  formatStatus,
  getEventStatusColor,
  getRegistrationStatusColor,
} from '../utils/format';
import { colors } from '../theme/tokens';
import { PaymentDialog } from '../components/common/PaymentDialog';
import { ConfirmationDialog } from '../components/common/ConfirmationDialog';
import { LoadingScreen } from '../components/common/LoadingScreen';
import { PaginationBar } from '../components/common/PaginationBar';
import {
  Grid,
  Card,
  CardContent,
  CardActions,
  Typography,
  Button,
  Chip,
  Box,
  TextField,
  Alert,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Checkbox,
  FormControlLabel,
  ToggleButton,
  ToggleButtonGroup,
} from '@mui/material';
import {
  CalendarToday as DateIcon,
  Room as LocationIcon,
  People as CapacityIcon,
  GridView as GridIcon,
  CalendarMonth as CalendarIcon,
} from '@mui/icons-material';

const EVENTS_PER_PAGE = 9;
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export const EventsList: React.FC = () => {
  const { user } = useAuth();
  const { mode } = useThemeMode();
  usePageMeta({ title: 'Events' });

  const [events, setEvents] = useState<EventSummary[]>([]);
  const [registrations, setRegistrations] = useState<RegistrationItem[]>([]);
  const [loading, setLoading] = useState(true);
  // Track missing poster uploads so cards show the placeholder instead of a broken image icon.
  const [brokenPosters, setBrokenPosters] = useState<Set<string>>(new Set());

  const [viewType, setViewType] = useState<'grid' | 'calendar'>('grid');
  const [currentMonth, setCurrentMonth] = useState(new Date());

  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [clubId, setClubId] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [feeType, setFeeType] = useState<'FREE' | 'PAID' | ''>('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [availableOnly, setAvailableOnly] = useState(false);
  const [clubs, setClubs] = useState<{ id: string; name: string }[]>([]);

  const [paymentOpen, setPaymentOpen] = useState(false);
  const [payingRegId, setPayingRegId] = useState<string | null>(null);
  const [payingAmount, setPayingAmount] = useState<number>(0);
  const [payingEventTitle, setPayingEventTitle] = useState<string>('');

  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deletingEventId, setDeletingEventId] = useState<string | null>(null);
  const [cancelConfirmOpen, setCancelConfirmOpen] = useState(false);
  const [cancellingRegId, setCancellingRegId] = useState<string | null>(null);

  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const fetchData = useCallback(async (pageVal = 1) => {
    setLoading(true);
    try {
      const isCalendar = viewType === 'calendar';
      const params = new URLSearchParams();
      params.append('page', (isCalendar ? 1 : pageVal).toString());
      params.append('limit', (isCalendar ? 100 : EVENTS_PER_PAGE).toString());
      if (search) params.append('search', search);
      if (clubId) params.append('clubId', clubId);
      if (statusFilter) params.append('status', statusFilter);
      if (feeType) params.append('feeType', feeType);
      const effectiveFrom = dateFrom
        ? new Date(dateFrom).toISOString()
        : isCalendar
          ? new Date(currentMonth.getFullYear(), currentMonth.getMonth(), 1).toISOString()
          : '';
      const effectiveTo = dateTo
        ? new Date(`${dateTo}T23:59:59`).toISOString()
        : isCalendar
          ? new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1, 0, 23, 59, 59, 999).toISOString()
          : '';
      if (effectiveFrom) params.append('dateFrom', effectiveFrom);
      if (effectiveTo) params.append('dateTo', effectiveTo);
      if (availableOnly) params.append('availableOnly', 'true');

      const [eventsRes, regsRes, clubsRes] = await Promise.all([
        api.get(`/events?${params.toString()}`),
        user?.role === 'STUDENT'
          ? api.get('/registrations/me?limit=100')
          : Promise.resolve({ data: { data: { registrations: [] as RegistrationItem[] } } }),
        api.get('/clubs'),
      ]);

      setEvents(eventsRes.data.data.events);
      setTotal(eventsRes.data.data.total || 0);
      setPage(eventsRes.data.data.page || 1);
      setClubs(clubsRes.data.data.clubs || []);

      if (user?.role === 'STUDENT') {
        setRegistrations(regsRes.data.data.registrations);
      }
    } catch (err) {
      setMessage({ type: 'error', text: getErrorMessage(err, 'Failed to load events.') });
    } finally {
      setLoading(false);
    }
  }, [user, search, clubId, statusFilter, feeType, dateFrom, dateTo, availableOnly, viewType, currentMonth]);

  useEffect(() => {
    fetchData(1);
  }, [user, clubId, statusFilter, feeType, dateFrom, dateTo, availableOnly, viewType, currentMonth]);

  const handleRegister = async (eventId: string, price: string | number, title: string) => {
    setMessage(null);
    try {
      const res = await api.post('/registrations', { eventId });
      const reg: RegistrationItem = res.data.data.registration;

      if (reg.status === 'PENDING') {
        setPayingRegId(reg.id);
        setPayingAmount(Number(price));
        setPayingEventTitle(title);
        setPaymentOpen(true);
        fetchData(page);
      } else {
        setMessage({
          type: 'success',
          text: reg.status === 'WAITLISTED' ? 'Successfully joined the waitlist!' : 'Registration successful!',
        });
        fetchData(page);
      }
    } catch (err) {
      setMessage({ type: 'error', text: getErrorMessage(err, 'Failed to register.') });
    }
  };

  const executeCancelRegistration = async () => {
    if (!cancellingRegId) return;
    setCancelConfirmOpen(false);
    setMessage(null);
    try {
      await api.put(`/registrations/${cancellingRegId}/cancel`);
      setMessage({ type: 'success', text: 'Registration cancelled.' });
      fetchData(page);
    } catch (err) {
      setMessage({ type: 'error', text: getErrorMessage(err, 'Failed to cancel registration.') });
    } finally {
      setCancellingRegId(null);
    }
  };

  const executeDeleteEvent = async () => {
    if (!deletingEventId) return;
    setDeleteConfirmOpen(false);
    setMessage(null);
    try {
      await api.delete(`/events/${deletingEventId}`);
      setMessage({ type: 'success', text: 'Event successfully deleted.' });
      fetchData(page);
    } catch (err) {
      setMessage({ type: 'error', text: getErrorMessage(err, 'Failed to delete event.') });
    } finally {
      setDeletingEventId(null);
    }
  };

  const getDaysInMonth = (date: Date) => {
    const year = date.getFullYear();
    const month = date.getMonth();
    const firstDayIndex = new Date(year, month, 1).getDay();
    const totalDays = new Date(year, month + 1, 0).getDate();

    const days: (Date | null)[] = [];
    for (let i = 0; i < firstDayIndex; i++) days.push(null);
    for (let i = 1; i <= totalDays; i++) days.push(new Date(year, month, i));
    return days;
  };

  if (loading) {
    return <LoadingScreen />;
  }

  return (
    <Box>
      <Box display="flex" flexWrap="wrap" gap={2} mb={4} alignItems="center">
        <TextField
          label="Search Events"
          variant="outlined"
          size="small"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') fetchData(1);
          }}
          sx={{ flexGrow: 1, minWidth: 200 }}
        />
        <Button variant="contained" onClick={() => fetchData(1)}>
          Search
        </Button>

        <FormControl size="small" sx={{ minWidth: 150 }}>
          <InputLabel>Department</InputLabel>
          <Select value={clubId} label="Department" onChange={(e) => setClubId(e.target.value)}>
            <MenuItem value="">All Departments</MenuItem>
            {clubs.map((c) => (
              <MenuItem key={c.id} value={c.id}>
                {c.name}
              </MenuItem>
            ))}
          </Select>
        </FormControl>

        <FormControl size="small" sx={{ minWidth: 150 }}>
          <InputLabel>Fee Type</InputLabel>
          <Select
            value={feeType}
            label="Fee Type"
            onChange={(e) => setFeeType(e.target.value as 'FREE' | 'PAID' | '')}
          >
            <MenuItem value="">All Fee Types</MenuItem>
            <MenuItem value="FREE">Free Event</MenuItem>
            <MenuItem value="PAID">Paid Event</MenuItem>
          </Select>
        </FormControl>

        <FormControl size="small" sx={{ minWidth: 150 }}>
          <InputLabel>Status</InputLabel>
          <Select value={statusFilter} label="Status" onChange={(e) => setStatusFilter(e.target.value)}>
            <MenuItem value="">All Statuses</MenuItem>
            <MenuItem value="APPROVED">Approved / Upcoming</MenuItem>
            <MenuItem value="ONGOING">Ongoing</MenuItem>
            <MenuItem value="COMPLETED">Completed</MenuItem>
          </Select>
        </FormControl>

        <TextField
          label="From Date"
          type="date"
          size="small"
          InputLabelProps={{ shrink: true }}
          value={dateFrom}
          onChange={(e) => setDateFrom(e.target.value)}
          sx={{ minWidth: 150 }}
        />
        <TextField
          label="To Date"
          type="date"
          size="small"
          InputLabelProps={{ shrink: true }}
          value={dateTo}
          onChange={(e) => setDateTo(e.target.value)}
          sx={{ minWidth: 150 }}
        />

        <FormControlLabel
          control={
            <Checkbox checked={availableOnly} onChange={(e) => setAvailableOnly(e.target.checked)} />
          }
          label="Available seats only"
        />

        <Box sx={{ flexGrow: 1 }} />
        <ToggleButtonGroup
          value={viewType}
          exclusive
          onChange={(_, next) => {
            if (next) setViewType(next);
          }}
          size="small"
        >
          <ToggleButton value="grid" aria-label="grid view">
            <GridIcon />
          </ToggleButton>
          <ToggleButton value="calendar" aria-label="calendar view">
            <CalendarIcon />
          </ToggleButton>
        </ToggleButtonGroup>
      </Box>

      {message && (
        <Alert severity={message.type} onClose={() => setMessage(null)} sx={{ mb: 3 }}>
          {message.text}
        </Alert>
      )}

      {viewType === 'grid' ? (
        events.length === 0 ? (
          <Box textAlign="center" py={6}>
            <Typography color="text.secondary">No events found matching your criteria.</Typography>
          </Box>
        ) : (
          <Grid container spacing={3}>
            {events.map((event) => {
              const reg = registrations.find((r) => r.eventId === event.id && r.status !== 'CANCELLED');
              const remaining = event.remainingSeats;

              return (
                <Grid item xs={12} sm={6} md={4} key={event.id}>
                  <Card sx={{ height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                    {event.poster && !brokenPosters.has(event.id) ? (
                      <Box
                        component="img"
                        src={getUploadUrl(event.poster)}
                        alt={event.title}
                        onError={() => setBrokenPosters((prev) => new Set(prev).add(event.id))}
                        sx={{
                          width: '100%',
                          height: 180,
                          objectFit: 'cover',
                          borderBottom: '1px solid',
                          borderColor: 'divider',
                        }}
                      />
                    ) : (
                      <Box
                        sx={{
                          width: '100%',
                          height: 180,
                          backgroundColor: mode === 'dark' ? colors.surfaceTile1 : colors.canvasParchment,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          borderBottom: '1px solid',
                          borderColor: 'divider',
                        }}
                      >
                        <Typography variant="subtitle1" color="text.secondary" sx={{ opacity: 0.8, fontWeight: 'bold' }}>
                          Department Event
                        </Typography>
                      </Box>
                    )}
                    <CardContent>
                      <Box display="flex" justifyContent="space-between" alignItems="start" mb={1.5}>
                        <Chip label={event.club.name} color="primary" size="small" variant="outlined" />
                        <Chip
                          label={event.isPaid ? formatCurrency(event.price) : 'Free Event'}
                          variant="outlined"
                          size="small"
                        />
                      </Box>

                      <Typography
                        variant="h6"
                        component={Link}
                        to={`/events/${event.id}`}
                        sx={{
                          fontWeight: 'bold',
                          mb: 1,
                          display: 'block',
                          textDecoration: 'none',
                          color: 'text.primary',
                          '&:hover': { color: 'primary.main' },
                        }}
                      >
                        {event.title}
                      </Typography>

                      <Typography
                        variant="body2"
                        color="text.secondary"
                        sx={{
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          display: '-webkit-box',
                          WebkitLineClamp: 3,
                          WebkitBoxOrient: 'vertical',
                          minHeight: 60,
                          mb: 2,
                        }}
                      >
                        {event.description}
                      </Typography>

                      <Box display="flex" flexDirection="column" gap={1}>
                        <Box display="flex" alignItems="center" gap={1}>
                          <DateIcon fontSize="small" color="action" />
                          <Typography variant="caption" color="text.secondary">
                            {new Date(event.date).toLocaleDateString()} at{' '}
                            {new Date(event.date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </Typography>
                        </Box>
                        <Box display="flex" alignItems="center" gap={1}>
                          <LocationIcon fontSize="small" color="action" />
                          <Typography variant="caption" color="text.secondary">
                            {event.location}
                          </Typography>
                        </Box>
                        <Box display="flex" alignItems="center" gap={1}>
                          <CapacityIcon fontSize="small" color="action" />
                          <Typography
                            variant="caption"
                            color={remaining === 0 ? 'error.main' : 'text.secondary'}
                            sx={{ fontWeight: remaining === 0 ? 'bold' : 'normal' }}
                          >
                            {remaining === 0 ? 'Capacity Full' : `${remaining} / ${event.capacity} seats left`}
                          </Typography>
                        </Box>
                      </Box>
                    </CardContent>

                    <CardActions sx={{ p: 2, pt: 0, flexDirection: 'column', gap: 1 }}>
                      {reg ? (
                        <Box width="100%">
                          <Box display="flex" justifyContent="space-between" alignItems="center" mb={1}>
                            <Typography variant="caption" sx={{ fontWeight: 'bold' }}>
                              Your Status:
                            </Typography>
                            <Chip label={formatStatus(reg.status)} color={getRegistrationStatusColor(reg.status)} size="small" />
                          </Box>
                          {reg.status === 'PENDING' && reg.payment?.status === 'PENDING' && (
                            <Button
                              fullWidth
                              variant="contained"
                              onClick={() => {
                                setPayingRegId(reg.id);
                                setPayingAmount(Number(event.price));
                                setPayingEventTitle(event.title);
                                setPaymentOpen(true);
                              }}
                              sx={{ mb: 1 }}
                            >
                              Submit Payment
                            </Button>
                          )}
                          <Button
                            fullWidth
                            variant="outlined"
                            color="error"
                            onClick={() => {
                              setCancellingRegId(reg.id);
                              setCancelConfirmOpen(true);
                            }}
                          >
                            Cancel Ticket
                          </Button>
                        </Box>
                      ) : event.status === 'APPROVED' ? (
                        user?.role === 'STUDENT' && (
                          <Button
                            fullWidth
                            variant="contained"
                            onClick={() => handleRegister(event.id, event.price, event.title)}
                          >
                            {remaining === 0 ? 'Join Waitlist' : 'Register Now'}
                          </Button>
                        )
                      ) : (
                        <Button fullWidth variant="outlined" disabled>
                          {formatStatus(event.status)}
                        </Button>
                      )}

                      {user?.role === 'ADMIN' && (
                        <Button
                          fullWidth
                          variant="contained"
                          color="error"
                          onClick={() => {
                            setDeletingEventId(event.id);
                            setDeleteConfirmOpen(true);
                          }}
                        >
                          Delete Event
                        </Button>
                      )}
                    </CardActions>
                  </Card>
                </Grid>
              );
            })}
          </Grid>
        )
      ) : (
        <Box sx={{ bgcolor: 'background.paper', borderRadius: 3, border: '1px solid', borderColor: 'divider', p: 3 }}>
          <Box display="flex" justifyContent="space-between" alignItems="center" mb={3}>
            <Button
              onClick={() => setCurrentMonth((prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1))}
              variant="outlined"
              size="small"
            >
              Previous
            </Button>
            <Typography variant="h5">
              {currentMonth.toLocaleString('en-US', { month: 'long', year: 'numeric' })}
            </Typography>
            <Button
              onClick={() => setCurrentMonth((prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1))}
              variant="outlined"
              size="small"
            >
              Next
            </Button>
          </Box>

          <Grid container columns={7} spacing={1} sx={{ mb: 1 }}>
            {WEEKDAYS.map((d) => (
              <Grid item xs={1} key={d} textAlign="center">
                <Typography variant="subtitle2" color="text.secondary">
                  {d}
                </Typography>
              </Grid>
            ))}
          </Grid>

          <Grid container columns={7} spacing={1}>
            {getDaysInMonth(currentMonth).map((day, idx) => {
              if (!day) {
                return (
                  <Grid
                    item
                    xs={1}
                    key={`empty-${idx}`}
                    sx={{ minHeight: 120, border: '1px solid', borderColor: 'divider', opacity: 0.3 }}
                  />
                );
              }

              const dayEvents = events.filter((ev) => {
                const evDate = new Date(ev.date);
                return (
                  evDate.getDate() === day.getDate() &&
                  evDate.getMonth() === day.getMonth() &&
                  evDate.getFullYear() === day.getFullYear()
                );
              });

              const isToday = new Date().toDateString() === day.toDateString();

              return (
                <Grid
                  item
                  xs={1}
                  key={day.toISOString()}
                  sx={{
                    minHeight: 120,
                    border: '1px solid',
                    borderColor: 'divider',
                    p: 1,
                    position: 'relative',
                    bgcolor: isToday ? 'action.selected' : 'transparent',
                  }}
                >
                  <Typography
                    variant="caption"
                    sx={{
                      fontWeight: isToday ? 'bold' : 'normal',
                      color: isToday ? 'primary.contrastText' : 'text.primary',
                      display: 'inline-block',
                      width: 22,
                      height: 22,
                      textAlign: 'center',
                      lineHeight: '22px',
                      borderRadius: '50%',
                      bgcolor: isToday ? 'primary.main' : 'transparent',
                    }}
                  >
                    {day.getDate()}
                  </Typography>

                  <Box sx={{ mt: 1, maxHeight: 85, overflowY: 'auto' }}>
                    {dayEvents.map((ev) => {
                      const statusColor = getEventStatusColor(ev.status);
                      const bgColor = statusColor === 'default' ? 'text.secondary' : `${statusColor}.main`;
                      return (
                        <Box
                          key={ev.id}
                          component={Link}
                          to={`/events/${ev.id}`}
                          sx={{
                            display: 'block',
                            fontSize: '0.7rem',
                            color: colors.onPrimary,
                            bgcolor: bgColor,
                            borderRadius: 1,
                            px: 0.5,
                            py: 0.2,
                            mb: 0.5,
                            textDecoration: 'none',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                            '&:hover': { opacity: 0.85 },
                          }}
                          title={ev.title}
                        >
                          {ev.title}
                        </Box>
                      );
                    })}
                  </Box>
                </Grid>
              );
            })}
          </Grid>
        </Box>
      )}

      {viewType === 'grid' && (
        <PaginationBar
          page={page}
          total={total}
          limit={EVENTS_PER_PAGE}
          onPageChange={fetchData}
          previousLabel="Previous"
          nextLabel="Next"
        />
      )}

      <PaymentDialog
        open={paymentOpen}
        onClose={() => setPaymentOpen(false)}
        registrationId={payingRegId}
        amount={payingAmount}
        eventTitle={payingEventTitle}
        onSuccess={() => {
          setMessage({
            type: 'success',
            text: 'Reference submitted. Your seat is held until an organiser verifies it.',
          });
          fetchData(page);
        }}
      />

      <ConfirmationDialog
        open={deleteConfirmOpen}
        title="Confirm Event Deletion"
        message="Are you sure you want to permanently delete this event and all associated registrations?"
        onConfirm={executeDeleteEvent}
        onCancel={() => {
          setDeleteConfirmOpen(false);
          setDeletingEventId(null);
        }}
        severity="error"
        confirmText="Delete"
      />

      <ConfirmationDialog
        open={cancelConfirmOpen}
        title="Cancel Registration"
        message="Are you sure you want to cancel your registration?"
        onConfirm={executeCancelRegistration}
        onCancel={() => {
          setCancelConfirmOpen(false);
          setCancellingRegId(null);
        }}
        severity="warning"
        confirmText="Cancel Registration"
        cancelText="Keep Registration"
      />
    </Box>
  );
};
