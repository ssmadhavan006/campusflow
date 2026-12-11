import React, { useCallback, useEffect, useState } from 'react';
import { Link as RouterLink, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../services/api';
import { getSocket } from '../../services/socket';
import { useAuth } from '../../context/AuthContext';
import { usePageMeta } from '../../hooks/usePageMeta';
import {
  Announcement,
  AttendanceRecord,
  EventAnalytics,
  EventDetailData,
  RegistrantItem,
} from '../../types/domain';
import { downloadProtectedFile } from '../../utils/download';
import { getErrorMessage } from '../../utils/errors';
import {
  formatCurrency,
  formatStatus,
  getEventStatusColor,
  getRegistrationStatusColor,
  toLocalDateTimeInput,
} from '../../utils/format';
import { AnnouncementsList } from '../../components/common/AnnouncementsList';
import { ConfirmationDialog } from '../../components/common/ConfirmationDialog';
import { LoadingScreen } from '../../components/common/LoadingScreen';
import { EventForm } from './components/EventForm';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Divider,
  FormControl,
  Grid,
  InputLabel,
  List,
  ListItem,
  ListItemText,
  MenuItem,
  Paper,
  Select,
  Snackbar,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tabs,
  TextField,
  Typography,
} from '@mui/material';
import {
  ArrowBack as BackIcon,
  Delete as DeleteIcon,
  GetApp as DownloadIcon,
} from '@mui/icons-material';

const WORKSPACE_TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'registrants', label: 'Registrants' },
  { id: 'attendance', label: 'Attendance' },
  { id: 'people', label: 'People' },
  { id: 'announcements', label: 'Announcements' },
  { id: 'settings', label: 'Settings' },
] as const;

type WorkspaceTab = (typeof WORKSPACE_TABS)[number]['id'];

const MANAGEABLE_REG_STATUSES = [
  'APPROVED',
  'REGISTRATION_CLOSED',
  'ONGOING',
  'COMPLETED',
  'ATTENDANCE_VERIFIED',
  'OD_GENERATED',
];

export const EventWorkspace: React.FC = () => {
  const { id, tab } = useParams<{ id: string; tab?: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();

  const activeTab: WorkspaceTab = WORKSPACE_TABS.some((t) => t.id === tab)
    ? (tab as WorkspaceTab)
    : 'overview';

  const [event, setEvent] = useState<EventDetailData | null>(null);
  const [analytics, setAnalytics] = useState<EventAnalytics | null>(null);
  const [registrants, setRegistrants] = useState<RegistrantItem[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [regSearch, setRegSearch] = useState('');
  const [regStatusFilter, setRegStatusFilter] = useState('');
  const [processingPaymentIds, setProcessingPaymentIds] = useState<Set<string>>(new Set());

  const [volunteerEmail, setVolunteerEmail] = useState('');
  const [coHostEmail, setCoHostEmail] = useState('');
  const [announcementText, setAnnouncementText] = useState('');
  const [postingAnnouncement, setPostingAnnouncement] = useState(false);

  const [revokeTargetId, setRevokeTargetId] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [toast, setToast] = useState<{ text: string; severity: 'success' | 'error' } | null>(null);

  usePageMeta({ title: event ? `Manage · ${event.title}` : 'Manage Event' });

  const loadWorkspace = useCallback(async () => {
    if (!id) return;
    try {
      const eventRes = await api.get(`/events/${id}`);
      const ev: EventDetailData = eventRes.data.data.event;
      setEvent(ev);

      const canLoadRegs = MANAGEABLE_REG_STATUSES.includes(ev.status);
      const [analyticsRes, regsRes, attRes, annRes] = await Promise.all([
        api.get(`/events/${id}/analytics`).catch(() => null),
        canLoadRegs ? api.get(`/registrations/event/${id}`).catch(() => null) : Promise.resolve(null),
        canLoadRegs ? api.get(`/attendance/event/${id}`).catch(() => null) : Promise.resolve(null),
        api.get(`/events/${id}/announcements`).catch(() => null),
      ]);

      setAnalytics(analyticsRes?.data?.data?.analytics ?? null);
      setRegistrants(regsRes?.data?.data?.registrations ?? []);
      setAttendance(attRes?.data?.data?.attendance ?? []);
      setAnnouncements(annRes?.data?.data?.announcements ?? []);
      setError(null);
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to load event workspace.'));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadWorkspace();
  }, [loadWorkspace]);

  useEffect(() => {
    if (!id) return;
    const socket = getSocket();
    socket.emit('event:join', id);

    const onAttendance = (record: AttendanceRecord) => {
      if (record.eventId && record.eventId !== id) return;
      setAttendance((prev) => (prev.some((a) => a.id === record.id) ? prev : [record, ...prev]));
    };

    const onRegistration = () => {
      loadWorkspace();
    };

    socket.on('attendance:new', onAttendance);
    socket.on('registration:update', onRegistration);

    return () => {
      socket.off('attendance:new', onAttendance);
      socket.off('registration:update', onRegistration);
      socket.emit('event:leave', id);
    };
  }, [id, loadWorkspace]);

  const notify = (text: string, severity: 'success' | 'error' = 'success') =>
    setToast({ text, severity });

  const handleTabChange = (_: unknown, nextTab: WorkspaceTab) => {
    navigate(nextTab === 'overview' ? `/organizer/events/${id}` : `/organizer/events/${id}/${nextTab}`);
  };

  const handleStatusChange = async (nextStatus: string) => {
    try {
      await api.put(`/events/${id}/status`, { status: nextStatus });
      notify(`Event moved to ${formatStatus(nextStatus)}.`);
      await loadWorkspace();
    } catch (err) {
      notify(getErrorMessage(err, 'Failed to update event status.'), 'error');
    }
  };

  const handleSubmitForApproval = async () => {
    try {
      await api.post(`/events/${id}/submit`);
      notify('Event submitted for HOD approval.');
      await loadWorkspace();
    } catch (err) {
      notify(getErrorMessage(err, 'Failed to submit event.'), 'error');
    }
  };

  const handleVerifyPayment = async (regId: string, reference: string, status: 'PAID' | 'FAILED') => {
    setProcessingPaymentIds((prev) => new Set(prev).add(regId));
    try {
      await api.post(`/registrations/${regId}/verify-payment`, { reference, status });
      notify(`Payment reference ${status === 'PAID' ? 'approved' : 'rejected'}.`);
      await loadWorkspace();
    } catch (err) {
      notify(getErrorMessage(err, 'Failed to verify payment.'), 'error');
    } finally {
      setProcessingPaymentIds((prev) => {
        const next = new Set(prev);
        next.delete(regId);
        return next;
      });
    }
  };

  const handleRevokeAttendance = async () => {
    if (!revokeTargetId) return;
    const target = revokeTargetId;
    setRevokeTargetId(null);
    try {
      await api.delete(`/attendance/revoke/${target}`);
      notify('Attendance scan revoked.');
      await loadWorkspace();
    } catch (err) {
      notify(getErrorMessage(err, 'Failed to revoke attendance.'), 'error');
    }
  };

  const handleExportCsv = async (type: 'registrations' | 'attendance') => {
    try {
      await downloadProtectedFile(`/events/${id}/export/${type}`, `event_${id}_${type}.csv`);
      notify(`Exported ${type} CSV.`);
    } catch (err) {
      notify(getErrorMessage(err, 'Failed to export CSV.'), 'error');
    }
  };

  const handleDownloadConsolidatedOD = async () => {
    setDownloading(true);
    try {
      await downloadProtectedFile(`/od/event/${id}/consolidated`, `consolidated_od_${id}.pdf`, 'application/pdf');
      notify('Consolidated OD letter downloaded.');
    } catch (err) {
      notify(getErrorMessage(err, 'Failed to download consolidated OD.'), 'error');
    } finally {
      setDownloading(false);
    }
  };

  if (loading) return <LoadingScreen />;
  if (error || !event) {
    return (
      <Box>
        <Button startIcon={<BackIcon />} component={RouterLink} to="/organizer-dashboard" sx={{ mb: 2 }}>
          Back to Organizer Dashboard
        </Button>
        <Alert severity="error">{error || 'Event not found.'}</Alert>
      </Box>
    );
  }

  const filteredRegistrants = registrants.filter((r) => {
    const q = regSearch.trim().toLowerCase();
    const matchesSearch =
      !q ||
      r.student.name.toLowerCase().includes(q) ||
      r.student.email.toLowerCase().includes(q) ||
      (r.student.rollNumber || '').toLowerCase().includes(q);
    const matchesStatus = !regStatusFilter || r.status === regStatusFilter;
    return matchesSearch && matchesStatus;
  });

  const canEdit = event.status === 'DRAFT' || event.status === 'REJECTED' || user?.role === 'ADMIN';

  return (
    <Box>
      <Box sx={{ mb: 3, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 2 }}>
        <Box>
          <Button
            size="small"
            startIcon={<BackIcon />}
            component={RouterLink}
            to="/organizer-dashboard"
            sx={{ mb: 1, px: 0 }}
          >
            All Managed Events
          </Button>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}>
            <Typography variant="h4">{event.title}</Typography>
            <Chip label={formatStatus(event.status)} color={getEventStatusColor(event.status)} size="small" />
          </Box>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            {event.club.name} · {new Date(event.date).toLocaleString()} · {event.location}
          </Typography>
        </Box>

        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
          {event.status === 'DRAFT' && (
            <Button variant="contained" onClick={handleSubmitForApproval}>
              Submit for Approval
            </Button>
          )}
          {event.status === 'APPROVED' && (
            <Button variant="contained" onClick={() => handleStatusChange('ONGOING')}>
              Start Event
            </Button>
          )}
          {event.status === 'ONGOING' && (
            <Button variant="contained" onClick={() => handleStatusChange('COMPLETED')}>
              Mark Completed
            </Button>
          )}
          {event.status === 'COMPLETED' && (
            <Button variant="contained" onClick={() => handleStatusChange('ATTENDANCE_VERIFIED')}>
              Submit Attendance Report
            </Button>
          )}
          {event.status === 'OD_GENERATED' && (
            <Button
              variant="outlined"
              startIcon={downloading ? <CircularProgress size={16} /> : <DownloadIcon />}
              onClick={handleDownloadConsolidatedOD}
              disabled={downloading}
            >
              Consolidated OD
            </Button>
          )}
        </Box>
      </Box>

      <Box sx={{ borderBottom: 1, borderColor: 'divider', mb: 3 }}>
        <Tabs value={activeTab} onChange={handleTabChange} variant="scrollable" scrollButtons="auto">
          {WORKSPACE_TABS.map((t) => (
            <Tab key={t.id} value={t.id} label={t.label} />
          ))}
        </Tabs>
      </Box>

      {activeTab === 'overview' && (
        <Grid container spacing={3}>
          <Grid item xs={12} sm={6} md={3} sx={{ display: 'flex' }}>
            <Card sx={{ width: '100%' }}>
              <CardContent>
                <Typography variant="caption" color="text.secondary">Registrations</Typography>
                <Typography variant="h4">{analytics?.totalRegistrations ?? event._count?.registrations ?? 0}</Typography>
                <Typography variant="caption" color="text.secondary">
                  {event.remainingSeats} / {event.capacity} seats remaining
                </Typography>
              </CardContent>
            </Card>
          </Grid>
          <Grid item xs={12} sm={6} md={3} sx={{ display: 'flex' }}>
            <Card sx={{ width: '100%' }}>
              <CardContent>
                <Typography variant="caption" color="text.secondary">Check-in Rate</Typography>
                <Typography variant="h4">{Math.round((analytics?.checkInRate ?? 0) * 100)}%</Typography>
                <Typography variant="caption" color="text.secondary">
                  {event._count?.attendance ?? attendance.length} scanned
                </Typography>
              </CardContent>
            </Card>
          </Grid>
          <Grid item xs={12} sm={6} md={3} sx={{ display: 'flex' }}>
            <Card sx={{ width: '100%' }}>
              <CardContent>
                <Typography variant="caption" color="text.secondary">Confirmed Revenue</Typography>
                <Typography variant="h4">
                  {event.isPaid ? formatCurrency(analytics?.revenue.collected ?? 0) : 'Free'}
                </Typography>
                {event.isPaid && (
                  <Typography variant="caption" color="text.secondary">
                    Pending: {formatCurrency(analytics?.revenue.pending ?? 0)}
                  </Typography>
                )}
              </CardContent>
            </Card>
          </Grid>
          <Grid item xs={12} sm={6} md={3} sx={{ display: 'flex' }}>
            <Card sx={{ width: '100%' }}>
              <CardContent>
                <Typography variant="caption" color="text.secondary">Registration Cutoff</Typography>
                <Typography variant="body1" sx={{ mt: 0.75 }}>
                  {event.registrationDeadline
                    ? new Date(event.registrationDeadline).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })
                    : 'Until event start'}
                </Typography>
                {event.category && (
                  <Typography variant="caption" color="text.secondary">
                    Category: {event.category}
                  </Typography>
                )}
              </CardContent>
            </Card>
          </Grid>

          <Grid item xs={12}>
            <Card>
              <CardContent>
                <Typography variant="h6" sx={{ mb: 1.5 }}>Event Details</Typography>
                <Typography variant="body2" color="text.secondary" sx={{ whiteSpace: 'pre-line', mb: 2 }}>
                  {event.description}
                </Typography>
                <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap' }}>
                  <Button variant="outlined" size="small" onClick={() => handleExportCsv('registrations')}>
                    Export Registrants CSV
                  </Button>
                  <Button variant="outlined" size="small" onClick={() => handleExportCsv('attendance')}>
                    Export Attendance CSV
                  </Button>
                </Box>
              </CardContent>
            </Card>
          </Grid>
        </Grid>
      )}

      {activeTab === 'registrants' && (
        <Box>
          <Box sx={{ display: 'flex', gap: 2, mb: 2.5, flexWrap: 'wrap', alignItems: 'center' }}>
            <TextField
              size="small"
              label="Search name, email, or roll number"
              value={regSearch}
              onChange={(e) => setRegSearch(e.target.value)}
              sx={{ minWidth: 260 }}
            />
            <FormControl size="small" sx={{ minWidth: 160 }}>
              <InputLabel>Status</InputLabel>
              <Select value={regStatusFilter} label="Status" onChange={(e) => setRegStatusFilter(e.target.value)}>
                <MenuItem value="">All</MenuItem>
                <MenuItem value="ACTIVE">Active</MenuItem>
                <MenuItem value="PENDING">Pending</MenuItem>
                <MenuItem value="WAITLISTED">Waitlisted</MenuItem>
                <MenuItem value="CANCELLED">Cancelled</MenuItem>
              </Select>
            </FormControl>
            <Box sx={{ flexGrow: 1 }} />
            <Button variant="outlined" size="small" onClick={() => handleExportCsv('registrations')}>
              Export CSV
            </Button>
          </Box>

          {filteredRegistrants.length === 0 ? (
            <Typography color="text.secondary" sx={{ py: 4, textAlign: 'center' }}>
              No registrants match the current filter.
            </Typography>
          ) : (
            <TableContainer component={Paper}>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>Student</TableCell>
                    <TableCell>Roll Number</TableCell>
                    <TableCell>Department</TableCell>
                    <TableCell>Status</TableCell>
                    <TableCell>Payment</TableCell>
                    <TableCell align="right">Actions</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {filteredRegistrants.map((r) => {
                    const busy = processingPaymentIds.has(r.id);
                    const canReviewRef = r.payment?.status === 'PENDING' && Boolean(r.payment.reference);
                    return (
                      <TableRow key={r.id}>
                        <TableCell>
                          <Typography variant="body2">{r.student.name}</Typography>
                          <Typography variant="caption" color="text.secondary">{r.student.email}</Typography>
                        </TableCell>
                        <TableCell>{r.student.rollNumber || '—'}</TableCell>
                        <TableCell>{r.student.department || '—'}</TableCell>
                        <TableCell>
                          <Chip label={formatStatus(r.status)} size="small" color={getRegistrationStatusColor(r.status)} />
                        </TableCell>
                        <TableCell>
                          {r.payment ? (
                            <Box>
                              <Typography variant="body2">{formatStatus(r.payment.status)}</Typography>
                              {r.payment.reference && (
                                <Typography variant="caption" color="text.secondary">
                                  Ref: {r.payment.reference}
                                </Typography>
                              )}
                            </Box>
                          ) : (
                            'Free'
                          )}
                        </TableCell>
                        <TableCell align="right">
                          {canReviewRef ? (
                            <Box sx={{ display: 'inline-flex', gap: 1 }}>
                              <Button
                                size="small"
                                variant="contained"
                                disabled={busy}
                                onClick={() => handleVerifyPayment(r.id, r.payment!.reference!, 'PAID')}
                              >
                                Approve
                              </Button>
                              <Button
                                size="small"
                                variant="outlined"
                                color="error"
                                disabled={busy}
                                onClick={() => handleVerifyPayment(r.id, r.payment!.reference!, 'FAILED')}
                              >
                                Reject
                              </Button>
                            </Box>
                          ) : (
                            '—'
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </Box>
      )}

      {activeTab === 'attendance' && (
        <Box>
          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
            <Typography variant="body2" color="text.secondary">
              {attendance.length} check-in(s) recorded
            </Typography>
            <Button variant="outlined" size="small" onClick={() => handleExportCsv('attendance')}>
              Export CSV
            </Button>
          </Box>

          {attendance.length === 0 ? (
            <Typography color="text.secondary" sx={{ py: 4, textAlign: 'center' }}>
              No attendance scans recorded yet.
            </Typography>
          ) : (
            <TableContainer component={Paper}>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>Student</TableCell>
                    <TableCell>Roll Number</TableCell>
                    <TableCell>Department</TableCell>
                    <TableCell>Scanned At</TableCell>
                    <TableCell>Scanned By</TableCell>
                    <TableCell align="right">Actions</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {attendance.map((a) => (
                    <TableRow key={a.id}>
                      <TableCell>{a.registration.student.name}</TableCell>
                      <TableCell>{a.registration.student.rollNumber || '—'}</TableCell>
                      <TableCell>{a.registration.student.department || '—'}</TableCell>
                      <TableCell>{new Date(a.scannedAt).toLocaleString()}</TableCell>
                      <TableCell>{a.volunteer.name}</TableCell>
                      <TableCell align="right">
                        <Button
                          size="small"
                          variant="outlined"
                          color="error"
                          onClick={() => setRevokeTargetId(a.id)}
                        >
                          Revoke
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </Box>
      )}

      {activeTab === 'people' && (
        <Grid container spacing={3}>
          <Grid item xs={12} md={6}>
            <Card>
              <CardContent>
                <Typography variant="h6" sx={{ mb: 2 }}>Gate Volunteers</Typography>
                <Box sx={{ display: 'flex', gap: 1, mb: 2 }}>
                  <TextField
                    size="small"
                    fullWidth
                    label="Volunteer Email"
                    value={volunteerEmail}
                    onChange={(e) => setVolunteerEmail(e.target.value)}
                  />
                  <Button
                    variant="contained"
                    onClick={async () => {
                      try {
                        await api.post(`/attendance/events/${id}/volunteers`, { email: volunteerEmail });
                        setVolunteerEmail('');
                        notify('Volunteer assigned.');
                        await loadWorkspace();
                      } catch (err) {
                        notify(getErrorMessage(err, 'Failed to assign volunteer.'), 'error');
                      }
                    }}
                    disabled={!volunteerEmail.trim()}
                  >
                    Add
                  </Button>
                </Box>
                <Divider sx={{ mb: 1 }} />
                {(event.volunteers || []).length === 0 ? (
                  <Typography variant="body2" color="text.secondary">
                    No volunteers assigned.
                  </Typography>
                ) : (
                  <List dense>
                    {(event.volunteers || []).map((v) => (
                      <ListItem
                        key={v.id}
                        secondaryAction={
                          <Button
                            size="small"
                            color="error"
                            startIcon={<DeleteIcon />}
                            onClick={async () => {
                              try {
                                await api.delete(`/attendance/events/${id}/volunteers/${v.user.id}`);
                                notify('Volunteer removed.');
                                await loadWorkspace();
                              } catch (err) {
                                notify(getErrorMessage(err, 'Failed to remove volunteer.'), 'error');
                              }
                            }}
                          >
                            Remove
                          </Button>
                        }
                      >
                        <ListItemText primary={v.user.name} secondary={v.user.email} />
                      </ListItem>
                    ))}
                  </List>
                )}
              </CardContent>
            </Card>
          </Grid>

          <Grid item xs={12} md={6}>
            <Card>
              <CardContent>
                <Typography variant="h6" sx={{ mb: 2 }}>Co-Hosts</Typography>
                <Box sx={{ display: 'flex', gap: 1, mb: 2 }}>
                  <TextField
                    size="small"
                    fullWidth
                    label="Faculty or HOD Email"
                    value={coHostEmail}
                    onChange={(e) => setCoHostEmail(e.target.value)}
                  />
                  <Button
                    variant="contained"
                    onClick={async () => {
                      try {
                        await api.post(`/events/${id}/co-hosts`, { email: coHostEmail });
                        setCoHostEmail('');
                        notify('Co-host assigned.');
                        await loadWorkspace();
                      } catch (err) {
                        notify(getErrorMessage(err, 'Failed to assign co-host.'), 'error');
                      }
                    }}
                    disabled={!coHostEmail.trim()}
                  >
                    Add
                  </Button>
                </Box>
                <Divider sx={{ mb: 1 }} />
                {(event.coHosts || []).length === 0 ? (
                  <Typography variant="body2" color="text.secondary">
                    No co-hosts assigned.
                  </Typography>
                ) : (
                  <List dense>
                    {(event.coHosts || []).map((c) => (
                      <ListItem key={c.id}>
                        <ListItemText primary={c.user.name} secondary={c.user.email} />
                      </ListItem>
                    ))}
                  </List>
                )}
              </CardContent>
            </Card>
          </Grid>
        </Grid>
      )}

      {activeTab === 'announcements' && (
        <Box sx={{ maxWidth: 720 }}>
          <Card sx={{ mb: 3 }}>
            <CardContent>
              <TextField
                fullWidth
                multiline
                rows={3}
                label="Post Announcement"
                value={announcementText}
                onChange={(e) => setAnnouncementText(e.target.value)}
                disabled={postingAnnouncement}
                sx={{ mb: 2 }}
              />
              <Button
                variant="contained"
                disabled={!announcementText.trim() || postingAnnouncement}
                onClick={async () => {
                  setPostingAnnouncement(true);
                  try {
                    const res = await api.post(`/events/${id}/announcements`, { content: announcementText });
                    setAnnouncements((prev) => [res.data.data.announcement, ...prev]);
                    setAnnouncementText('');
                    notify('Announcement posted.');
                  } catch (err) {
                    notify(getErrorMessage(err, 'Failed to post announcement.'), 'error');
                  } finally {
                    setPostingAnnouncement(false);
                  }
                }}
              >
                {postingAnnouncement ? 'Posting...' : 'Post Announcement'}
              </Button>
            </CardContent>
          </Card>

          <AnnouncementsList
            announcements={announcements}
            emptyText="No announcements have been posted for this event yet."
          />
        </Box>
      )}

      {activeTab === 'settings' && (
        <Box>
          {!canEdit && (
            <Alert severity="info" sx={{ mb: 3 }}>
              Events can only be edited while in Draft or Rejected status (unless signed in as Admin).
            </Alert>
          )}
          {canEdit && (
            <EventForm
              heading="Edit Event Settings"
              submitLabel="Save Changes"
              existingPoster={event.poster}
              initialValues={{
                title: event.title,
                description: event.description,
                date: toLocalDateTimeInput(event.date),
                registrationDeadline: event.registrationDeadline
                  ? toLocalDateTimeInput(event.registrationDeadline)
                  : '',
                duration: event.duration,
                location: event.location,
                category: event.category || '',
                capacity: event.capacity,
                isPaid: event.isPaid,
                price: Number(event.price),
              }}
              onSubmit={async (values) => {
                await api.put(`/events/${id}`, {
                  ...values,
                  registrationDeadline: values.registrationDeadline || null,
                  category: values.category || null,
                });
                notify('Event details updated.');
                await loadWorkspace();
              }}
            />
          )}
        </Box>
      )}

      <ConfirmationDialog
        open={Boolean(revokeTargetId)}
        title="Revoke Attendance Scan"
        message="Are you sure you want to revoke this student's check-in record?"
        onConfirm={handleRevokeAttendance}
        onCancel={() => setRevokeTargetId(null)}
        severity="error"
        confirmText="Revoke"
      />

      <Snackbar
        open={Boolean(toast)}
        autoHideDuration={4000}
        onClose={() => setToast(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
      >
        <Alert onClose={() => setToast(null)} severity={toast?.severity || 'success'} sx={{ width: '100%' }}>
          {toast?.text}
        </Alert>
      </Snackbar>
    </Box>
  );
};
