import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { api } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { usePageMeta } from '../../hooks/usePageMeta';
import { getErrorMessage } from '../../utils/errors';
import { enqueueScan, listPendingScans, QueuedGateScan, removeScans } from '../../utils/gateQueue';
import { AttendanceRecord } from '../../types/domain';
import { radii, type as type_ } from '../../theme/tokens';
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
  InputLabel,
  MenuItem,
  Select,
  Tab,
  Tabs,
  TextField,
  Typography,
} from '@mui/material';
import {
  CheckCircle as SuccessIcon,
  Error as ErrorIcon,
  WifiOff as OfflineIcon,
} from '@mui/icons-material';

interface ScannableEvent {
  id: string;
  title: string;
  date: string;
  location: string;
  club: { name: string };
}

interface LogEntry {
  id: string;
  at: Date;
  ok: boolean;
  label: string;
  detail: string;
}

const RESUME_AFTER_SUCCESS_MS = 2200;
const RESUME_AFTER_ERROR_MS = 4500;

function getDeviceId(): string {
  try {
    const existing = localStorage.getItem('campusflow_device_id');
    if (existing) return existing;
    const generated = typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `dev_${Date.now()}`;
    localStorage.setItem('campusflow_device_id', generated);
    return generated;
  } catch {
    return 'web-scanner';
  }
}

export const VolunteerScanner: React.FC = () => {
  usePageMeta({ title: 'Gate Scanner' });
  const { user } = useAuth();

  const [events, setEvents] = useState<ScannableEvent[]>([]);
  const [selectedEventId, setSelectedEventId] = useState('');
  const [modeTab, setModeTab] = useState<'camera' | 'manual'>('camera');

  const [cameras, setCameras] = useState<{ id: string; label: string }[]>([]);
  const [selectedCameraId, setSelectedCameraId] = useState('');
  const [cameraError, setCameraError] = useState<string | null>(null);

  const [scanResult, setScanResult] = useState<AttendanceRecord | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [queuedNotice, setQueuedNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [scannerActive, setScannerActive] = useState(true);

  const [manualIdentifier, setManualIdentifier] = useState('');
  const [manualSubmitting, setManualSubmitting] = useState(false);

  const [pendingScans, setPendingScans] = useState<QueuedGateScan[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [online, setOnline] = useState(navigator.onLine);

  const resumeTimer = useRef<ReturnType<typeof setTimeout>>();
  const inFlight = useRef(false);
  const lastToken = useRef<string | null>(null);
  const successCount = log.filter((e) => e.ok).length;

  const refreshQueue = useCallback(async () => {
    if (!user?.id) return;
    try {
      const items = await listPendingScans(user.id, selectedEventId || undefined);
      setPendingScans(items);
    } catch {
      setPendingScans([]);
    }
  }, [user?.id, selectedEventId]);

  useEffect(() => {
    api
      .get('/attendance/my-scannable-events')
      .then((res) => {
        const list: ScannableEvent[] = res.data.data.events || [];
        setEvents(list);
        if (list.length > 0 && !selectedEventId) {
          setSelectedEventId(list[0].id);
        }
      })
      .catch(() => undefined);
  }, [selectedEventId]);

  useEffect(() => {
    refreshQueue();
  }, [refreshQueue]);

  const syncPendingScans = useCallback(async () => {
    if (!user?.id || !selectedEventId || !navigator.onLine || syncing) return;
    const queued = await listPendingScans(user.id, selectedEventId);
    if (queued.length === 0) return;

    setSyncing(true);
    try {
      const res = await api.post('/attendance/scan-batch', {
        eventId: selectedEventId,
        scans: queued.map((q) => ({
          clientScanId: q.clientScanId,
          qrToken: q.qrToken,
          scannedAt: q.scannedAt,
          deviceId: q.deviceId,
        })),
      });
      const results: { clientScanId: string; status: string; reason?: string }[] =
        res.data.data.results || [];
      const resolvedIds = results
        .filter((r) => r.status === 'RECORDED' || r.status === 'ALREADY_SCANNED' || r.status === 'REJECTED')
        .map((r) => r.clientScanId);

      await removeScans(resolvedIds);
      await refreshQueue();

      const syncedEntries: LogEntry[] = results.map((r) => ({
        id: r.clientScanId,
        at: new Date(),
        ok: r.status === 'RECORDED' || r.status === 'ALREADY_SCANNED',
        label: r.status === 'RECORDED' ? 'Synced scan' : r.status === 'ALREADY_SCANNED' ? 'Already recorded' : 'Sync rejected',
        detail: r.reason || 'Offline queue synced',
      }));
      if (syncedEntries.length > 0) {
        setLog((prev) => [...syncedEntries, ...prev].slice(0, 25));
      }
    } catch {
      // Leave pending scans queued until next sync attempt.
    } finally {
      setSyncing(false);
    }
  }, [user?.id, selectedEventId, syncing, refreshQueue]);

  useEffect(() => {
    const goOnline = () => {
      setOnline(true);
      syncPendingScans();
    };
    const goOffline = () => setOnline(false);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, [syncPendingScans]);

  const resume = useCallback(() => {
    clearTimeout(resumeTimer.current);
    setScanResult(null);
    setScanError(null);
    setQueuedNotice(null);
    lastToken.current = null;
    inFlight.current = false;
    setScannerActive(true);
  }, []);

  useEffect(() => {
    Html5Qrcode.getCameras()
      .then((list) => {
        const mapped = list.map((c) => ({ id: c.id, label: c.label || 'Camera' }));
        setCameras(mapped);
        if (mapped.length > 0 && !selectedCameraId) {
          setSelectedCameraId(mapped[0].id);
        }
      })
      .catch(() => {
        // Fallback to facingMode environment if enumerate fails before permission prompt.
      });
  }, [selectedCameraId]);

  useEffect(() => {
    if (modeTab !== 'camera' || !scannerActive || !selectedEventId) return;

    const qr = new Html5Qrcode('reader');
    let stopped = false;

    const handleDecode = async (decodedText: string) => {
      if (inFlight.current || decodedText === lastToken.current) return;
      inFlight.current = true;
      lastToken.current = decodedText;

      setScannerActive(false);
      setLoading(true);
      setScanError(null);
      setScanResult(null);
      setQueuedNotice(null);

      try {
        if (!navigator.onLine) {
          throw new Error('OFFLINE_SCAN');
        }
        const res = await api.post('/attendance/scan', {
          qrToken: decodedText,
          deviceId: getDeviceId(),
        });
        const attendance: AttendanceRecord = res.data.data.attendance;
        const student = attendance.registration.student;
        setScanResult(attendance);
        setLog((prev) =>
          [
            {
              id: `${Date.now()}`,
              at: new Date(),
              ok: true,
              label: student.name,
              detail: student.rollNumber || student.department || 'Checked in',
            },
            ...prev,
          ].slice(0, 25)
        );
        resumeTimer.current = setTimeout(resume, RESUME_AFTER_SUCCESS_MS);
      } catch (err) {
        const isNetworkDrop =
          !navigator.onLine || (err instanceof Error && err.message === 'OFFLINE_SCAN');

        if (isNetworkDrop && user?.id && selectedEventId) {
          const item: QueuedGateScan = {
            clientScanId:
              typeof crypto !== 'undefined' && crypto.randomUUID
                ? crypto.randomUUID()
                : `scan_${Date.now()}_${Math.random().toString(36).slice(2)}`,
            eventId: selectedEventId,
            volunteerId: user.id,
            qrToken: decodedText,
            scannedAt: new Date().toISOString(),
            deviceId: getDeviceId(),
          };
          await enqueueScan(item);
          await refreshQueue();
          setQueuedNotice('Saved offline. Will sync automatically when connectivity returns.');
          setLog((prev) =>
            [
              {
                id: item.clientScanId,
                at: new Date(),
                ok: true,
                label: 'Queued offline',
                detail: 'Pending network sync',
              },
              ...prev,
            ].slice(0, 25)
          );
          resumeTimer.current = setTimeout(resume, RESUME_AFTER_SUCCESS_MS);
        } else {
          const message = getErrorMessage(err, 'Check-in failed.');
          setScanError(message);
          setLog((prev) =>
            [
              {
                id: `${Date.now()}`,
                at: new Date(),
                ok: false,
                label: 'Rejected',
                detail: message,
              },
              ...prev,
            ].slice(0, 25)
          );
          resumeTimer.current = setTimeout(resume, RESUME_AFTER_ERROR_MS);
        }
      } finally {
        setLoading(false);
        inFlight.current = false;
      }
    };

    const cameraConfig = selectedCameraId || { facingMode: 'environment' };
    setCameraError(null);
    qr.start(
      cameraConfig,
      { fps: 10, qrbox: { width: 240, height: 240 } },
      handleDecode,
      () => undefined
    ).catch(() => {
      if (!stopped) {
        setCameraError('Unable to start camera. Check browser camera permissions or use Manual Lookup.');
      }
    });

    return () => {
      stopped = true;
      if (qr.isScanning) {
        qr.stop()
          .then(() => qr.clear())
          .catch(() => undefined);
      }
    };
  }, [modeTab, scannerActive, selectedEventId, selectedCameraId, resume, refreshQueue, user?.id]);

  useEffect(() => () => clearTimeout(resumeTimer.current), []);

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEventId || !manualIdentifier.trim()) return;
    setManualSubmitting(true);
    setScanError(null);
    setScanResult(null);
    try {
      const res = await api.post('/attendance/manual', {
        eventId: selectedEventId,
        identifier: manualIdentifier.trim(),
      });
      const attendance: AttendanceRecord = res.data.data.attendance;
      setScanResult(attendance);
      setManualIdentifier('');
      setLog((prev) =>
        [
          {
            id: `${Date.now()}`,
            at: new Date(),
            ok: true,
            label: attendance.registration.student.name,
            detail: 'Checked in via manual lookup',
          },
          ...prev,
        ].slice(0, 25)
      );
    } catch (err) {
      setScanError(getErrorMessage(err, 'Manual check-in failed.'));
    } finally {
      setManualSubmitting(false);
    }
  };

  return (
    <Box sx={{ maxWidth: 560, mx: 'auto' }}>
      <Typography component="h1" sx={{ ...type_.displayMd, mb: 1 }}>
        Gate check-in
      </Typography>
      <Typography sx={{ ...type_.body, mb: 3 }} color="text.secondary">
        Select an event, then scan tickets or look up attendees by roll number or email.
      </Typography>

      <FormControl fullWidth size="small" sx={{ mb: 2 }}>
        <InputLabel>Active Event</InputLabel>
        <Select
          value={selectedEventId}
          label="Active Event"
          onChange={(e) => setSelectedEventId(e.target.value)}
        >
          {events.map((ev) => (
            <MenuItem key={ev.id} value={ev.id}>
              {ev.title} · {ev.club.name}
            </MenuItem>
          ))}
        </Select>
      </FormControl>

      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap', mb: 3 }}>
        <Chip label={`${successCount} checked in`} variant="outlined" />
        {pendingScans.length > 0 && (
          <>
            <Chip label={`${pendingScans.length} queued offline`} color="warning" variant="outlined" />
            {online && (
              <Button size="small" variant="outlined" onClick={syncPendingScans} disabled={syncing}>
                {syncing ? 'Syncing...' : 'Sync now'}
              </Button>
            )}
          </>
        )}
        {!online && (
          <Chip
            icon={<OfflineIcon sx={{ fontSize: 15 }} />}
            label="Offline mode"
            color="error"
            variant="outlined"
          />
        )}
      </Box>

      {!online && (
        <Alert severity="warning" sx={{ mb: 3 }}>
          Network unavailable. Camera scans will queue locally on this device until connectivity returns.
        </Alert>
      )}

      {events.length === 0 ? (
        <Alert severity="info">
          No scannable events are currently assigned or open for check-in.
        </Alert>
      ) : (
        <>
          <Box sx={{ borderBottom: 1, borderColor: 'divider', mb: 3 }}>
            <Tabs value={modeTab} onChange={(_, v) => setModeTab(v)}>
              <Tab value="camera" label="Camera QR Scan" />
              <Tab value="manual" label="Manual Lookup" />
            </Tabs>
          </Box>

          {loading && (
            <Box sx={{ py: 6, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
              <CircularProgress size={32} />
              <Typography sx={{ ...type_.caption, mt: 2 }} color="text.secondary">
                Verifying ticket...
              </Typography>
            </Box>
          )}

          {queuedNotice && !loading && (
            <Alert severity="info" sx={{ mb: 3 }}>
              {queuedNotice}
            </Alert>
          )}

          {scanResult && !loading && (
            <Card sx={{ mb: 3 }}>
              <CardContent sx={{ textAlign: 'center', py: 4 }}>
                <SuccessIcon sx={{ color: 'success.main', fontSize: 48, mb: 1.5 }} />
                <Typography sx={{ ...type_.displayMd, mb: 0.5 }}>
                  {scanResult.registration.student.name}
                </Typography>
                <Typography sx={{ ...type_.lead, fontSize: 20 }} color="text.secondary">
                  {scanResult.registration.student.rollNumber || 'No roll number'}
                </Typography>
                <Typography sx={{ ...type_.caption, mt: 1.5 }} color="text.secondary">
                  {scanResult.registration.student.department || 'Department not recorded'} ·{' '}
                  {new Date(scanResult.scannedAt).toLocaleTimeString()}
                </Typography>
                {modeTab === 'camera' && (
                  <Button variant="outlined" onClick={resume} sx={{ mt: 2.5 }}>
                    Scan next now
                  </Button>
                )}
              </CardContent>
            </Card>
          )}

          {scanError && !loading && (
            <Card sx={{ mb: 3 }}>
              <CardContent sx={{ textAlign: 'center', py: 4 }}>
                <ErrorIcon sx={{ color: 'error.main', fontSize: 48, mb: 1.5 }} />
                <Alert severity="error" sx={{ textAlign: 'left', mb: 2.5 }}>
                  {scanError}
                </Alert>
                {modeTab === 'camera' && (
                  <Button variant="contained" onClick={resume}>
                    Scan next
                  </Button>
                )}
              </CardContent>
            </Card>
          )}

          {modeTab === 'camera' && scannerActive && !loading && (
            <Box>
              {cameras.length > 1 && (
                <FormControl fullWidth size="small" sx={{ mb: 2 }}>
                  <InputLabel>Camera</InputLabel>
                  <Select
                    value={selectedCameraId}
                    label="Camera"
                    onChange={(e) => setSelectedCameraId(e.target.value)}
                  >
                    {cameras.map((cam) => (
                      <MenuItem key={cam.id} value={cam.id}>
                        {cam.label}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
              )}

              {cameraError && (
                <Alert severity="error" sx={{ mb: 2 }}>
                  {cameraError}
                </Alert>
              )}

              <Box
                sx={{
                  width: '100%',
                  overflow: 'hidden',
                  borderRadius: `${radii.lg}px`,
                  border: '1px solid',
                  borderColor: 'divider',
                  bgcolor: 'background.paper',
                  p: 1,
                }}
              >
                <div id="reader" style={{ width: '100%' }} />
              </Box>
            </Box>
          )}

          {modeTab === 'manual' && (
            <Card>
              <CardContent>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                  Manual lookup requires an active network connection and checks in active registrants by roll number or email.
                </Typography>
                <Box component="form" onSubmit={handleManualSubmit} sx={{ display: 'flex', gap: 1.5 }}>
                  <TextField
                    fullWidth
                    size="small"
                    label="Student roll number or email"
                    required
                    value={manualIdentifier}
                    onChange={(e) => setManualIdentifier(e.target.value)}
                    disabled={!online || manualSubmitting}
                  />
                  <Button
                    type="submit"
                    variant="contained"
                    disabled={!online || manualSubmitting || !manualIdentifier.trim()}
                    sx={{ whiteSpace: 'nowrap', flexShrink: 0 }}
                  >
                    {manualSubmitting ? <CircularProgress size={18} color="inherit" /> : 'Check in'}
                  </Button>
                </Box>
              </CardContent>
            </Card>
          )}
        </>
      )}

      {log.length > 0 && (
        <Box sx={{ mt: 5 }}>
          <Typography sx={{ ...type_.captionStrong, mb: 1.5 }}>This session</Typography>
          <Divider />
          {log.map((entry) => (
            <Box
              key={entry.id}
              sx={{
                display: 'flex',
                alignItems: 'baseline',
                gap: 2,
                py: 1.25,
                borderBottom: '1px solid',
                borderColor: 'divider',
              }}
            >
              <Typography sx={{ ...type_.microLegal, minWidth: 62 }} color="text.secondary">
                {entry.at.toLocaleTimeString()}
              </Typography>
              <Box sx={{ flexGrow: 1 }}>
                <Typography sx={{ ...type_.captionStrong }} color={entry.ok ? 'text.primary' : 'error.main'}>
                  {entry.label}
                </Typography>
                <Typography sx={{ ...type_.finePrint }} color="text.secondary">
                  {entry.detail}
                </Typography>
              </Box>
            </Box>
          ))}
        </Box>
      )}
    </Box>
  );
};
