import React, { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { Box, Container, Typography, Divider, Chip, Button } from '@mui/material';
import {
  CheckCircleOutline as ValidIcon,
  HighlightOff as InvalidIcon,
  ErrorOutline as NotFoundIcon,
} from '@mui/icons-material';
import { publicApi } from '../services/api';
import { isNotFoundError } from '../utils/errors';
import { radii, spacing, type as type_ } from '../theme/tokens';
import { usePageMeta } from '../hooks/usePageMeta';
import { GlobalNavBar } from '../components/common/GlobalNavBar';
import { LoadingScreen } from '../components/common/LoadingScreen';

interface VerifiedLetter {
  valid: boolean;
  revoked: boolean;
  verificationId: string;
  referenceNumber?: string | null;
  academicTerm?: string | null;
  revocationReason?: string | null;
  revokedAt?: string | null;
  studentName: string;
  department: string | null;
  eventTitle: string;
  eventDate: string;
  eventDuration: number;
  eventLocation: string;
  approvedBy: string;
  approvedAt: string;
  checkedInAt: string | null;
}

type State =
  | { kind: 'loading' }
  | { kind: 'found'; letter: VerifiedLetter }
  | { kind: 'missing' }
  | { kind: 'error'; message: string };

/**
 * Public verification of a printed On-Duty letter for readers without an account.
 */
export const VerifyOD: React.FC = () => {
  const { verificationId } = useParams<{ verificationId: string }>();
  const [state, setState] = useState<State>({ kind: 'loading' });

  usePageMeta({
    title: 'Verify On-Duty Letter',
    description:
      'Confirm whether a printed CampusFlow On-Duty letter is genuine and check if it has been revoked.',
    og: { title: 'Verify an On-Duty Letter — CampusFlow' },
    canonical: true,
  });

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      try {
        const res = await publicApi.get(`/od/verify/${verificationId}`);
        if (!cancelled) setState({ kind: 'found', letter: res.data.data.letter });
      } catch (err) {
        if (cancelled) return;
        if (isNotFoundError(err)) {
          setState({ kind: 'missing' });
        } else {
          setState({
            kind: 'error',
            message: 'Could not reach the verification service. Please try again shortly.',
          });
        }
      }
    };

    if (verificationId) load();
    return () => {
      cancelled = true;
    };
  }, [verificationId]);

  const row = (label: string, value: React.ReactNode) => (
    <Box
      sx={{
        display: 'flex',
        flexDirection: { xs: 'column', sm: 'row' },
        gap: { xs: 0.5, sm: 3 },
        py: 1.75,
        borderBottom: '1px solid',
        borderColor: 'divider',
      }}
    >
      <Typography sx={{ ...type_.caption, minWidth: 168 }} color="text.secondary">
        {label}
      </Typography>
      <Typography sx={{ ...type_.body }}>{value}</Typography>
    </Box>
  );

  return (
    <Box sx={{ minHeight: '100vh', bgcolor: 'background.default' }}>
      <GlobalNavBar position="static" maxWidth="md" />

      <Container maxWidth="md" sx={{ py: { xs: 6, md: `${spacing.section}px` } }}>
        {state.kind === 'loading' && <LoadingScreen size={28} />}

        {state.kind === 'error' && (
          <Box sx={{ textAlign: 'center', py: 8 }}>
            <Typography sx={{ ...type_.displayMd, mb: 1.5 }}>Verification unavailable</Typography>
            <Typography sx={{ ...type_.body }} color="text.secondary">
              {state.message}
            </Typography>
          </Box>
        )}

        {state.kind === 'missing' && (
          <Box sx={{ textAlign: 'center', py: 8 }}>
            <NotFoundIcon sx={{ fontSize: 56, color: 'text.secondary', mb: 2 }} />
            <Typography sx={{ ...type_.displayLg, mb: 1.5 }}>No matching letter</Typography>
            <Typography sx={{ ...type_.body, maxWidth: 520, mx: 'auto' }} color="text.secondary">
              No On-Duty letter carries the verification ID{' '}
              <Box component="span" sx={{ ...type_.bodyStrong }}>
                {verificationId}
              </Box>
              . Check the ID against the printed certificate — if it matches, this document
              was not issued by CampusFlow.
            </Typography>
          </Box>
        )}

        {state.kind === 'found' && (
          <>
            <Box sx={{ textAlign: 'center', mb: 6 }}>
              {state.letter.valid ? (
                <ValidIcon sx={{ fontSize: 56, color: 'success.main', mb: 2 }} />
              ) : (
                <InvalidIcon sx={{ fontSize: 56, color: 'error.main', mb: 2 }} />
              )}

              <Typography sx={{ ...type_.displayLg, mb: 1.5 }}>
                {state.letter.valid ? 'Genuine On-Duty letter' : 'This letter has been revoked'}
              </Typography>

              <Typography sx={{ ...type_.lead, maxWidth: 620, mx: 'auto' }} color="text.secondary">
                {state.letter.valid
                  ? `Issued by CampusFlow for ${state.letter.studentName}, and currently valid.`
                  : `This letter was issued for ${state.letter.studentName} but has since been withdrawn by the department. It should not be accepted.`}
              </Typography>

              <Chip
                label={state.letter.verificationId}
                variant="outlined"
                sx={{ mt: 3, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' }}
              />
            </Box>

            <Divider />

            <Box sx={{ py: 2 }}>
              {state.letter.referenceNumber && row('Reference number', state.letter.referenceNumber)}
              {state.letter.academicTerm && row('Academic term', state.letter.academicTerm)}
              {row('Student', state.letter.studentName)}
              {row('Department', state.letter.department || 'Not recorded')}
              {row('Event', state.letter.eventTitle)}
              {row(
                'Event date',
                `${new Date(state.letter.eventDate).toLocaleString()} · ${state.letter.eventDuration} minutes`
              )}
              {row('Venue', state.letter.eventLocation)}
              {row(
                'Checked in at',
                state.letter.checkedInAt
                  ? new Date(state.letter.checkedInAt).toLocaleString()
                  : 'No gate scan recorded'
              )}
              {row('Approved by', state.letter.approvedBy)}
              {row('Approved on', new Date(state.letter.approvedAt).toLocaleString())}
              {state.letter.revoked && state.letter.revokedAt && row('Revoked on', new Date(state.letter.revokedAt).toLocaleString())}
              {state.letter.revoked && state.letter.revocationReason && row('Revocation reason', state.letter.revocationReason)}
            </Box>

            <Box
              sx={{
                mt: 4,
                p: 3,
                borderRadius: `${radii.lg}px`,
                border: '1px solid',
                borderColor: 'divider',
              }}
            >
              <Typography sx={{ ...type_.caption }} color="text.secondary">
                These details are read directly from the CampusFlow record for this
                verification ID. Attendance is recorded by scanning the student's ticket at
                the venue gate; the letter is issued only after the department approves the
                check-in log.
              </Typography>
            </Box>
          </>
        )}

        <Box sx={{ mt: 6, textAlign: 'center' }}>
          <Button component={Link} to="/" variant="outlined" size="small">
            Go to CampusFlow
          </Button>
        </Box>
      </Container>
    </Box>
  );
};
