import React, { useState, useEffect } from 'react';
import { api } from '../../services/api';
import { usePageMeta } from '../../hooks/usePageMeta';
import { EventSummary, RegistrantItem } from '../../types/domain';
import { downloadProtectedFile } from '../../utils/download';
import { getErrorMessage } from '../../utils/errors';
import { formatStatus, getEventStatusColor } from '../../utils/format';
import { LoadingScreen } from '../../components/common/LoadingScreen';
import {
  Box,
  Card,
  CardContent,
  Typography,
  Button,
  Grid,
  Chip,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  Alert,
  CircularProgress,
  Tabs,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Paper,
  Snackbar,
} from '@mui/material';
import {
  CheckCircle as ApproveIcon,
  Cancel as RejectIcon,
  Assignment as ODIcon,
} from '@mui/icons-material';

export const FacultyDashboard: React.FC = () => {
  usePageMeta({ title: 'Approvals' });
  const [events, setEvents] = useState<EventSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [tabIndex, setTabIndex] = useState(0);

  const [actionOpen, setActionOpen] = useState(false);
  const [selectedEvent, setSelectedEvent] = useState<EventSummary | null>(null);
  const [comments, setComments] = useState('');
  const [actionLoading, setActionLoading] = useState(false);
  const [alert, setAlert] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [revokeSingleConfirmOpen, setRevokeSingleConfirmOpen] = useState(false);
  const [revokingVerificationId, setRevokingVerificationId] = useState<string | null>(null);
  const [revocationReason, setRevocationReason] = useState('');

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [toastSeverity, setToastSeverity] = useState<'success' | 'error'>('success');

  const [odListOpen, setOdListOpen] = useState(false);
  const [odEvent, setOdEvent] = useState<EventSummary | null>(null);
  const [odRegistrations, setOdRegistrations] = useState<RegistrantItem[]>([]);
  const [odListLoading, setOdListLoading] = useState(false);

  const triggerToast = (message: string, severity: 'success' | 'error' = 'success') => {
    setToastMessage(message);
    setToastSeverity(severity);
  };

  const fetchEvents = async () => {
    try {
      const res = await api.get(
        '/events?status=PENDING_APPROVAL,COMPLETED,ATTENDANCE_VERIFIED,OD_GENERATED&limit=100'
      );
      setEvents(res.data.data.events);
    } catch (err) {
      triggerToast(getErrorMessage(err, 'Failed to load events.'), 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchEvents();
  }, []);

  const handleOpenAction = (event: EventSummary) => {
    setSelectedEvent(event);
    setComments('');
    setAlert(null);
    setActionOpen(true);
  };

  const handleReview = async (approved: boolean) => {
    if (!selectedEvent) return;
    setActionLoading(true);
    setAlert(null);

    try {
      await api.post(`/events/${selectedEvent.id}/approve`, {
        approved,
        comments: comments || undefined,
      });
      setActionOpen(false);
      fetchEvents();
    } catch (err) {
      setAlert({ type: 'error', text: getErrorMessage(err, 'Failed to submit review.') });
    } finally {
      setActionLoading(false);
    }
  };

  const handleApproveOD = async (event: EventSummary) => {
    setLoading(true);
    try {
      await api.post(`/od/approve-event/${event.id}`, undefined, { timeout: 60000 });
      fetchEvents();
      triggerToast('On-Duty letters approved successfully.', 'success');
    } catch (err) {
      triggerToast(getErrorMessage(err, 'Failed to approve OD generation.'), 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleOpenODList = async (event: EventSummary) => {
    setOdEvent(event);
    setOdListOpen(true);
    setOdListLoading(true);
    try {
      const res = await api.get(`/registrations/event/${event.id}`);
      const attended = (res.data.data.registrations as RegistrantItem[]).filter((r) => r.attendance);
      setOdRegistrations(attended);
    } catch (err) {
      triggerToast(getErrorMessage(err, 'Failed to load attendees.'), 'error');
    } finally {
      setOdListLoading(false);
    }
  };

  const executeRevokeSingleOD = async () => {
    if (!revokingVerificationId || revocationReason.trim().length < 3) return;
    setRevokeSingleConfirmOpen(false);
    try {
      await api.post(`/od/revoke/${revokingVerificationId}`, { reason: revocationReason.trim() });
      triggerToast('OD letter revoked successfully.', 'success');
      setRevocationReason('');
      if (odEvent) handleOpenODList(odEvent);
    } catch (err) {
      triggerToast(getErrorMessage(err, 'Failed to revoke OD letter.'), 'error');
    } finally {
      setRevokingVerificationId(null);
    }
  };

  const handleDownloadOD = async (verificationId: string, studentName: string) => {
    try {
      await downloadProtectedFile(
        `/od/download/${verificationId}`,
        `OD_${studentName.replace(/\s+/g, '_')}.pdf`
      );
    } catch (err) {
      triggerToast(getErrorMessage(err, 'Failed to download OD letter.'), 'error');
    }
  };

  const pendingApprovalEvents = events.filter((e) => e.status === 'PENDING_APPROVAL');
  const pendingODEvents = events.filter(
    (e) =>
      e.status === 'ATTENDANCE_VERIFIED' ||
      e.status === 'COMPLETED' ||
      e.status === 'OD_GENERATED'
  );

  if (loading) {
    return <LoadingScreen />;
  }

  return (
    <Box>
      <Box mb={4}>
        <Typography variant="h4" sx={{ mb: 0.75 }}>
          Department Approvals & On-Duty
        </Typography>
        <Typography variant="body2" color="text.secondary">
          Review submitted events and approve On-Duty letters for your department.
        </Typography>
      </Box>

      <Box sx={{ borderBottom: 1, borderColor: 'divider', mb: 3 }}>
        <Tabs value={tabIndex} onChange={(_, val) => setTabIndex(val)} aria-label="Faculty coordination tasks">
          <Tab label={`Event Approvals (${pendingApprovalEvents.length})`} />
          <Tab label={`On-Duty Requisitions (${pendingODEvents.length})`} />
        </Tabs>
      </Box>

      {tabIndex === 0 && (
        <Box>
          {pendingApprovalEvents.length === 0 ? (
            <Typography color="text.secondary" textAlign="center" py={4}>
              No events pending approval at this time.
            </Typography>
          ) : (
            <Grid container spacing={3}>
              {pendingApprovalEvents.map((event) => (
                <Grid item xs={12} key={event.id}>
                  <Card>
                    <CardContent
                      sx={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: 2,
                      }}
                    >
                      <Box>
                        <Typography variant="h6" sx={{ fontWeight: 'bold', mb: 0.5 }}>
                          {event.title}
                        </Typography>
                        <Typography variant="body2" color="text.secondary" paragraph sx={{ mb: 1 }}>
                          Department: {event.club.name} | Organizer: {event.organizer.name}
                        </Typography>
                        <Typography variant="body2" color="text.secondary">
                          Date: {new Date(event.date).toLocaleString()} | Venue: {event.location}
                        </Typography>
                      </Box>
                      <Button
                        variant="contained"
                        color="primary"
                        startIcon={<ApproveIcon />}
                        onClick={() => handleOpenAction(event)}
                      >
                        Review Request
                      </Button>
                    </CardContent>
                  </Card>
                </Grid>
              ))}
            </Grid>
          )}
        </Box>
      )}

      {tabIndex === 1 && (
        <Box>
          {pendingODEvents.length === 0 ? (
            <Typography color="text.secondary" textAlign="center" py={4}>
              No OD requisitions pending approval.
            </Typography>
          ) : (
            <Grid container spacing={3}>
              {pendingODEvents.map((event) => (
                <Grid item xs={12} key={event.id}>
                  <Card>
                    <CardContent
                      sx={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: 2,
                      }}
                    >
                      <Box>
                        <Box display="flex" alignItems="center" gap={1.5} mb={0.5}>
                          <Typography variant="h6">
                            {event.title}
                          </Typography>
                          <Chip label={formatStatus(event.status)} color={getEventStatusColor(event.status)} size="small" />
                        </Box>
                        <Typography variant="body2" color="text.secondary" paragraph sx={{ mb: 1 }}>
                          Department: {event.club.name} | Organizer: {event.organizer.name}
                        </Typography>
                        <Typography variant="body2" color="text.secondary">
                          Date: {new Date(event.date).toLocaleDateString()} | Duration: {event.duration} minutes
                        </Typography>
                      </Box>
                      <Box display="flex" gap={1}>
                        {event.status === 'OD_GENERATED' ? (
                          <Button
                            variant="contained"
                            color="primary"
                            startIcon={<ODIcon />}
                            onClick={() => handleOpenODList(event)}
                          >
                            Manage OD Letters
                          </Button>
                        ) : (
                          <Button
                            variant="contained"
                            startIcon={<ODIcon />}
                            onClick={() => handleApproveOD(event)}
                          >
                            Approve OD Generation
                          </Button>
                        )}
                      </Box>
                    </CardContent>
                  </Card>
                </Grid>
              ))}
            </Grid>
          )}
        </Box>
      )}

      <Dialog open={actionOpen} onClose={() => setActionOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ fontWeight: 'bold' }}>Review Event: {selectedEvent?.title}</DialogTitle>
        <DialogContent>
          <Typography variant="subtitle2" sx={{ fontWeight: 'bold', mt: 1 }}>
            Description
          </Typography>
          <Typography variant="body2" color="text.secondary" paragraph sx={{ mb: 2 }}>
            {selectedEvent?.description}
          </Typography>

          {alert && <Alert severity={alert.type} sx={{ mb: 2 }}>{alert.text}</Alert>}

          <TextField
            fullWidth
            label="Comments (Optional for approval, required for rejection)"
            multiline
            rows={3}
            variant="outlined"
            size="small"
            value={comments}
            onChange={(e) => setComments(e.target.value)}
            disabled={actionLoading}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setActionOpen(false)} disabled={actionLoading}>
            Cancel
          </Button>
          <Button
            onClick={() => handleReview(false)}
            variant="outlined"
            color="error"
            startIcon={<RejectIcon />}
            disabled={actionLoading || !comments}
          >
            Reject
          </Button>
          <Button
            onClick={() => handleReview(true)}
            variant="contained"
            color="primary"
            startIcon={<ApproveIcon />}
            disabled={actionLoading}
          >
            Approve
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={odListOpen} onClose={() => setOdListOpen(false)} maxWidth="lg" fullWidth>
        <DialogTitle sx={{ fontWeight: 'bold' }}>
          On-Duty Letter Management - {odEvent?.title}
        </DialogTitle>
        <DialogContent>
          {odListLoading ? (
            <Box display="flex" justifyContent="center" p={4}>
              <CircularProgress />
            </Box>
          ) : odRegistrations.length === 0 ? (
            <Typography color="text.secondary" p={2}>
              No students checked in for this event (no attendance scans).
            </Typography>
          ) : (
            <TableContainer component={Paper} sx={{ mt: 2 }}>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell sx={{ fontWeight: 'bold' }}>Student</TableCell>
                    <TableCell sx={{ fontWeight: 'bold' }}>Roll Number</TableCell>
                    <TableCell sx={{ fontWeight: 'bold' }}>Verification ID</TableCell>
                    <TableCell sx={{ fontWeight: 'bold' }}>OD Status</TableCell>
                    <TableCell sx={{ fontWeight: 'bold' }}>Actions</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {odRegistrations.map((reg) => {
                    const od = reg.odLetter;
                    return (
                      <TableRow key={reg.id}>
                        <TableCell>
                          <Typography variant="body2" sx={{ fontWeight: 600 }}>
                            {reg.student.name}
                          </Typography>
                          <Typography variant="caption" color="text.secondary">
                            {reg.student.email}
                          </Typography>
                        </TableCell>
                        <TableCell>{reg.student.rollNumber || 'N/A'}</TableCell>
                        <TableCell>
                          {od ? (
                            <Typography sx={{ fontFamily: 'monospace', fontSize: '0.85rem' }}>
                              {od.verificationId}
                            </Typography>
                          ) : (
                            'Not generated'
                          )}
                        </TableCell>
                        <TableCell>
                          {od ? (
                            <Chip
                              label={od.revoked ? 'Revoked' : 'Active'}
                              color={od.revoked ? 'error' : 'success'}
                              size="small"
                            />
                          ) : (
                            <Chip label="Pending" color="warning" size="small" />
                          )}
                        </TableCell>
                        <TableCell>
                          <Box display="flex" gap={1}>
                            {od && !od.revoked && (
                              <Button
                                size="small"
                                variant="outlined"
                                onClick={() => handleDownloadOD(od.verificationId, reg.student.name)}
                              >
                                Download
                              </Button>
                            )}
                            {od && !od.revoked ? (
                              <Button
                                size="small"
                                variant="outlined"
                                color="error"
                                onClick={() => {
                                  setRevokingVerificationId(od.verificationId);
                                  setRevocationReason('');
                                  setRevokeSingleConfirmOpen(true);
                                }}
                              >
                                Revoke
                              </Button>
                            ) : !od ? (
                              <Typography variant="caption" color="text.secondary">
                                No Actions
                              </Typography>
                            ) : null}
                          </Box>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOdListOpen(false)}>Close</Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={revokeSingleConfirmOpen}
        onClose={() => {
          setRevokeSingleConfirmOpen(false);
          setRevokingVerificationId(null);
        }}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle>Revoke On-Duty Letter</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            Provide a plain-text reason for revoking this letter. This reason appears on the public verification page.
          </Typography>
          <TextField
            fullWidth
            label="Revocation reason"
            required
            multiline
            rows={2}
            value={revocationReason}
            onChange={(e) => setRevocationReason(e.target.value)}
            inputProps={{ maxLength: 200 }}
            helperText={`${revocationReason.trim().length} / 200 characters (min 3)`}
          />
        </DialogContent>
        <DialogActions>
          <Button
            onClick={() => {
              setRevokeSingleConfirmOpen(false);
              setRevokingVerificationId(null);
            }}
          >
            Cancel
          </Button>
          <Button
            variant="contained"
            color="error"
            onClick={executeRevokeSingleOD}
            disabled={revocationReason.trim().length < 3}
          >
            Revoke OD
          </Button>
        </DialogActions>
      </Dialog>

      <Snackbar
        open={!!toastMessage}
        autoHideDuration={4000}
        onClose={() => setToastMessage(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
      >
        <Alert onClose={() => setToastMessage(null)} severity={toastSeverity} sx={{ width: '100%' }}>
          {toastMessage}
        </Alert>
      </Snackbar>
    </Box>
  );
};
