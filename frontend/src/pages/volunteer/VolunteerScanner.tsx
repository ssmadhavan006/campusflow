import React, { useState, useEffect, useRef, useCallback } from 'react';
import axios from 'axios';
import { api } from '../../services/api';
import { usePageMeta } from '../../hooks/usePageMeta';
import { Html5QrcodeScanner } from 'html5-qrcode';
import {
  Box,
  Card,
  CardContent,
  Typography,
  Button,
  Alert,
  CircularProgress,
  Divider,
  Chip,
  useTheme,
} from '@mui/material';
import {
  CheckCircle as SuccessIcon,
  Error as ErrorIcon,
  WifiOff as OfflineIcon,
} from '@mui/icons-material';
import { radii, type as type_ } from '../../theme/tokens';

interface ScannedStudent {
  name: string;
  rollNumber: string | null;
  department: string | null;
}

interface ScanResult {
  scannedAt: string;
  registration: { student: ScannedStudent };
}

interface LogEntry {
  id: string;
  at: Date;
  ok: boolean;
  label: string;
  detail: string;
}

/**
 * How long a verdict stays on screen before the camera resumes.
 *
 * A gate has a queue behind it. Requiring a tap between every student turns the
 * volunteer into the bottleneck, so a successful scan clears itself and the camera
 * comes back on its own. Failures hold longer — those are the ones a volunteer has to
 * read and act on.
 */
const RESUME_AFTER_SUCCESS_MS = 2200;
const RESUME_AFTER_ERROR_MS = 5000;

export const VolunteerScanner: React.FC = () => {
  usePageMeta({ title: 'Gate Scanner' });
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';

  const [scanResult, setScanResult] = useState<ScanResult | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [scannerActive, setScannerActive] = useState(true);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [online, setOnline] = useState(navigator.onLine);

  const resumeTimer = useRef<ReturnType<typeof setTimeout>>();
  // The scanner library calls back on every decoded frame. Without this guard a single
  // ticket held in front of the lens posts several times before state updates land,
  // and the student sees a spurious "duplicate scan" error for their own check-in.
  const inFlight = useRef(false);
  const lastToken = useRef<string | null>(null);

  const successCount = log.filter((e) => e.ok).length;

  useEffect(() => {
    const goOnline = () => setOnline(true);
    const goOffline = () => setOnline(false);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  const resume = useCallback(() => {
    clearTimeout(resumeTimer.current);
    setScanResult(null);
    setScanError(null);
    lastToken.current = null;
    setScannerActive(true);
  }, []);

  useEffect(() => {
    if (!scannerActive) return;

    const scanner = new Html5QrcodeScanner(
      'reader',
      { fps: 10, qrbox: { width: 250, height: 250 }, rememberLastUsedCamera: true },
      false
    );

    const onScanSuccess = async (decodedText: string) => {
      if (inFlight.current || decodedText === lastToken.current) return;
      inFlight.current = true;
      lastToken.current = decodedText;

      setScannerActive(false);
      setLoading(true);
      setScanError(null);
      setScanResult(null);

      try {
        const res = await api.post('/attendance/scan', { qrToken: decodedText });
        const attendance: ScanResult = res.data.data.attendance;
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
        const message =
          (axios.isAxiosError(err) ? err.response?.data?.message : undefined) ||
          (!navigator.onLine
            ? 'No connection. Check-in needs network access — reconnect and scan again.'
            : 'Check-in failed.');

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
      } finally {
        setLoading(false);
        inFlight.current = false;
      }
    };

    scanner.render(onScanSuccess, () => {
      // Ignore the per-frame "no QR found" ticks — they are not errors.
    });

    return () => {
      scanner.clear().catch(() => {
        // The widget is already gone if the component unmounted mid-render.
      });
    };
  }, [scannerActive, resume]);

  useEffect(() => () => clearTimeout(resumeTimer.current), []);

  return (
    <Box sx={{ maxWidth: 520, mx: 'auto' }}>
      <Typography component="h1" sx={{ ...type_.displayMd, mb: 1 }}>
        Gate check-in
      </Typography>
      <Typography sx={{ ...type_.body, mb: 1 }} color="text.secondary">
        Point the camera at a student's ticket. Successful scans clear themselves, so you can
        keep the queue moving.
      </Typography>

      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 4 }}>
        <Chip label={`${successCount} checked in`} variant="outlined" />
        {!online && (
          <Chip
            icon={<OfflineIcon sx={{ fontSize: 15 }} />}
            label="Offline"
            color="error"
            variant="outlined"
          />
        )}
      </Box>

      {!online && (
        <Alert severity="warning" sx={{ mb: 3 }}>
          You are offline. Check-in records go straight to the server, so scans will fail until
          the connection is back — students already scanned are safely recorded.
        </Alert>
      )}

      {loading && (
        <Box sx={{ py: 8, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
          <CircularProgress size={32} />
          <Typography sx={{ ...type_.caption, mt: 2 }} color="text.secondary">
            Verifying ticket…
          </Typography>
        </Box>
      )}

      {scanResult && !loading && (
        <Card sx={{ mb: 3 }}>
          <CardContent sx={{ textAlign: 'center', py: 5 }}>
            <SuccessIcon sx={{ color: 'success.main', fontSize: 56, mb: 2 }} />

            {/* The volunteer's job is to match this name to the face in front of them,
                so it gets display size — everything else is supporting detail. */}
            <Typography sx={{ ...type_.displayMd, mb: 0.5 }}>
              {scanResult.registration.student.name}
            </Typography>
            <Typography sx={{ ...type_.lead, fontSize: 21 }} color="text.secondary">
              {scanResult.registration.student.rollNumber || 'No roll number on file'}
            </Typography>
            <Typography sx={{ ...type_.caption, mt: 2 }} color="text.secondary">
              {scanResult.registration.student.department || 'Department not recorded'} · checked
              in at {new Date(scanResult.scannedAt).toLocaleTimeString()}
            </Typography>

            <Button variant="outlined" onClick={resume} sx={{ mt: 3 }}>
              Scan next now
            </Button>
          </CardContent>
        </Card>
      )}

      {scanError && !loading && (
        <Card sx={{ mb: 3 }}>
          <CardContent sx={{ textAlign: 'center', py: 5 }}>
            <ErrorIcon sx={{ color: 'error.main', fontSize: 56, mb: 2 }} />
            <Typography sx={{ ...type_.displayMd, mb: 2 }}>Not checked in</Typography>
            <Alert severity="error" sx={{ textAlign: 'left', mb: 3 }}>
              {scanError}
            </Alert>
            <Button variant="contained" onClick={resume}>
              Scan next
            </Button>
          </CardContent>
        </Card>
      )}

      {scannerActive && !loading && (
        <Box
          sx={{
            position: 'relative',
            width: '100%',
            overflow: 'hidden',
            borderRadius: `${radii.lg}px`,
            border: '1px solid',
            borderColor: 'divider',
            p: 2,
            '& #reader__dashboard_section_csr button': {
              borderRadius: `${radii.pill}px !important`,
              border: 'none !important',
              padding: '8px 15px !important',
              background: `${theme.palette.primary.main} !important`,
              color: '#ffffff !important',
              font: 'inherit !important',
              fontSize: '14px !important',
              cursor: 'pointer',
            },
            '& #reader select': {
              borderRadius: `${radii.sm}px`,
              padding: '6px 8px',
              background: isDark ? '#2a2a2c' : '#ffffff',
              color: theme.palette.text.primary,
              border: `1px solid ${theme.palette.divider}`,
            },
            '& #reader__status_span, & #reader__header_message': {
              ...type_.finePrint,
              color: `${theme.palette.text.secondary} !important`,
              border: 'none !important',
              background: 'transparent !important',
            },
            '& #reader a': { color: `${theme.palette.primary.main} !important` },
          }}
        >
          <div id="reader" style={{ width: '100%' }} />
        </Box>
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
              <Typography
                sx={{ ...type_.microLegal, minWidth: 62 }}
                color="text.secondary"
              >
                {entry.at.toLocaleTimeString()}
              </Typography>
              <Box sx={{ flexGrow: 1 }}>
                <Typography
                  sx={{ ...type_.captionStrong }}
                  color={entry.ok ? 'text.primary' : 'error.main'}
                >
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
