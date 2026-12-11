import React, { useState, useEffect } from 'react';
import { api } from '../../services/api';
import { usePageMeta } from '../../hooks/usePageMeta';
import { RegistrationItem } from '../../types/domain';
import { downloadProtectedFile } from '../../utils/download';
import { getErrorMessage } from '../../utils/errors';
import { formatCurrency, formatStatus, getRegistrationStatusColor } from '../../utils/format';
import { colors } from '../../theme/tokens';
import { PaymentDialog } from '../../components/common/PaymentDialog';
import { ConfirmationDialog } from '../../components/common/ConfirmationDialog';
import { LoadingScreen } from '../../components/common/LoadingScreen';
import { PaginationBar } from '../../components/common/PaginationBar';
import {
  Box,
  Card,
  CardContent,
  Typography,
  Button,
  Chip,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  Alert,
  Grid,
} from '@mui/material';
import { QRCodeSVG } from 'qrcode.react';
import {
  QrCode as QrIcon,
  Cancel as CancelIcon,
  Payment as PaymentIcon,
} from '@mui/icons-material';

const REGISTRATIONS_PER_PAGE = 5;

export const StudentRegistrations: React.FC = () => {
  usePageMeta({ title: 'My Registrations' });
  const [registrations, setRegistrations] = useState<RegistrationItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);

  const [qrOpen, setQrOpen] = useState(false);
  const [activeQrToken, setActiveQrToken] = useState<string | null>(null);
  const [activeEventTitle, setActiveEventTitle] = useState('');

  const [paymentOpen, setPaymentOpen] = useState(false);
  const [payingRegId, setPayingRegId] = useState<string | null>(null);
  const [payingAmount, setPayingAmount] = useState<number>(0);
  const [payingEventTitle, setPayingEventTitle] = useState<string>('');

  const [cancelConfirmOpen, setCancelConfirmOpen] = useState(false);
  const [cancellingRegId, setCancellingRegId] = useState<string | null>(null);

  const [alert, setAlert] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const fetchRegistrations = async (pageVal = 1) => {
    try {
      const res = await api.get(`/registrations/me?page=${pageVal}&limit=${REGISTRATIONS_PER_PAGE}`);
      setRegistrations(res.data.data.registrations);
      setTotal(res.data.data.total || 0);
      setPage(res.data.data.page || 1);
    } catch (err) {
      setAlert({ type: 'error', text: getErrorMessage(err, 'Failed to load registrations.') });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRegistrations(1);
  }, []);

  const executeCancel = async () => {
    if (!cancellingRegId) return;
    setCancelConfirmOpen(false);
    setAlert(null);
    try {
      await api.put(`/registrations/${cancellingRegId}/cancel`);
      setAlert({ type: 'success', text: 'Registration cancelled successfully.' });
      fetchRegistrations(page);
    } catch (err) {
      setAlert({ type: 'error', text: getErrorMessage(err, 'Failed to cancel registration.') });
    } finally {
      setCancellingRegId(null);
    }
  };

  if (loading) {
    return <LoadingScreen />;
  }

  return (
    <Box>
      <Box mb={4}>
        <Typography variant="h4" sx={{ mb: 0.75 }}>
          My Event Registrations
        </Typography>
        <Typography variant="body2" color="text.secondary">
          View registered events, access signed QR tickets, and export calendar invites.
        </Typography>
      </Box>

      {alert && (
        <Alert severity={alert.type} onClose={() => setAlert(null)} sx={{ mb: 3 }}>
          {alert.text}
        </Alert>
      )}

      {registrations.length === 0 ? (
        <Box textAlign="center" py={6}>
          <Typography color="text.secondary">You have not registered for any events yet.</Typography>
        </Box>
      ) : (
        <Grid container spacing={3}>
          {registrations.map((reg) => (
            <Grid item xs={12} key={reg.id}>
              <Card>
                <CardContent
                  sx={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 2,
                  }}
                >
                  <Box>
                    <Box display="flex" alignItems="center" gap={1.5} mb={1}>
                      <Typography variant="h6">
                        {reg.event.title}
                      </Typography>
                      <Chip label={formatStatus(reg.status)} color={getRegistrationStatusColor(reg.status)} size="small" />
                      {reg.attendance && <Chip label="Attended" color="success" size="small" variant="outlined" />}
                    </Box>
                    <Typography variant="body2" color="text.secondary" paragraph sx={{ mb: 1 }}>
                      Department: {reg.event.club.name} | Date: {new Date(reg.event.date).toLocaleString()}
                    </Typography>
                    <Typography variant="body2" color="text.secondary">
                      Location: {reg.event.location}
                      {reg.event.isPaid && ` | Fee: ${formatCurrency(reg.event.price)} (${formatStatus(reg.payment?.status || 'PENDING')})`}
                    </Typography>
                  </Box>

                  <Box display="flex" gap={1.5} flexWrap="wrap">
                    {reg.status === 'PENDING' && (
                      <Button
                        variant="contained"
                        startIcon={<PaymentIcon />}
                        onClick={() => {
                          setPayingRegId(reg.id);
                          setPayingAmount(Number(reg.event.price));
                          setPayingEventTitle(reg.event.title);
                          setPaymentOpen(true);
                        }}
                      >
                        Complete Payment
                      </Button>
                    )}

                    {reg.status === 'ACTIVE' && (
                      <>
                        <Button
                          variant="contained"
                          color="primary"
                          startIcon={<QrIcon />}
                          onClick={() => {
                            setActiveQrToken(reg.qrToken);
                            setActiveEventTitle(reg.event.title);
                            setQrOpen(true);
                          }}
                        >
                          View QR Ticket
                        </Button>
                        <Button
                          variant="outlined"
                          onClick={() =>
                            downloadProtectedFile(
                              `/events/${reg.eventId}/ics`,
                              `${reg.event.title.replace(/\s+/g, '_')}.ics`
                            ).catch((err) =>
                              setAlert({ type: 'error', text: getErrorMessage(err, 'Failed to download calendar invite.') })
                            )
                          }
                        >
                          Add to Calendar (.ics)
                        </Button>
                      </>
                    )}

                    {reg.status !== 'CANCELLED' && (
                      <Button
                        variant="outlined"
                        color="error"
                        startIcon={<CancelIcon />}
                        onClick={() => {
                          setCancellingRegId(reg.id);
                          setCancelConfirmOpen(true);
                        }}
                      >
                        Cancel
                      </Button>
                    )}
                  </Box>
                </CardContent>
              </Card>
            </Grid>
          ))}
        </Grid>
      )}

      <PaginationBar
        page={page}
        total={total}
        limit={REGISTRATIONS_PER_PAGE}
        onPageChange={fetchRegistrations}
      />

      <Dialog open={qrOpen} onClose={() => setQrOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ textAlign: 'center', fontWeight: 'bold' }}>
          Your Event Entry Ticket
        </DialogTitle>
        <DialogContent sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', py: 3 }}>
          <Typography variant="subtitle1" sx={{ fontWeight: 600, mb: 2, textAlign: 'center' }}>
            {activeEventTitle}
          </Typography>
          <Box p={2} sx={{ bgcolor: colors.canvas, borderRadius: 3, display: 'flex' }}>
            {activeQrToken && <QRCodeSVG value={activeQrToken} size={200} />}
          </Box>
          {activeQrToken && (
            <Box sx={{ mt: 2.5, width: '100%' }}>
              <Typography variant="caption" color="text.secondary" display="block" sx={{ mb: 0.5, textAlign: 'center' }}>
                Ticket Token (click to select and copy):
              </Typography>
              <TextField
                size="small"
                fullWidth
                InputProps={{ readOnly: true }}
                value={activeQrToken}
                onClick={async (e) => {
                  const input = e.target as HTMLInputElement;
                  input.select();
                  try {
                    await navigator.clipboard.writeText(activeQrToken);
                  } catch {
                    // Clipboard access can be denied; input remains selected.
                  }
                }}
                sx={{
                  '& input': { textAlign: 'center', fontSize: '0.75rem', fontFamily: 'monospace', cursor: 'pointer' },
                }}
              />
            </Box>
          )}
          <Typography variant="caption" color="text.secondary" sx={{ mt: 2.5, textAlign: 'center' }}>
            Present this QR code to the volunteer at the event gate to verify your attendance.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button fullWidth onClick={() => setQrOpen(false)} variant="contained">
            Close
          </Button>
        </DialogActions>
      </Dialog>

      <PaymentDialog
        open={paymentOpen}
        onClose={() => setPaymentOpen(false)}
        registrationId={payingRegId}
        amount={payingAmount}
        eventTitle={payingEventTitle}
        onSuccess={() => {
          setAlert({
            type: 'success',
            text: 'Reference submitted. Your seat is held until an organiser verifies it.',
          });
          fetchRegistrations(page);
        }}
      />

      <ConfirmationDialog
        open={cancelConfirmOpen}
        title="Confirm Cancellation"
        message="Are you sure you want to cancel this registration?"
        onConfirm={executeCancel}
        onCancel={() => {
          setCancelConfirmOpen(false);
          setCancellingRegId(null);
        }}
        severity="warning"
        confirmText="Cancel Registration"
      />
    </Box>
  );
};
