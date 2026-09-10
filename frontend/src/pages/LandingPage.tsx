import React from 'react';
import { useNavigate, Link as RouterLink } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { usePageMeta } from '../hooks/usePageMeta';
import { Box, Typography, Button, Container, Grid, Link } from '@mui/material';
import { colors, radii, spacing, productShadow, type as type_ } from '../theme/tokens';

/**
 * The public landing page, built on the template's tile rhythm.
 *
 * Each section is a full-bleed tile occupying roughly a viewport, and the tiles
 * alternate light → dark → parchment. The colour change is the only divider: there are
 * no section borders, no cards floating over gradients, and no shadow anywhere except
 * the one under the ticket mock, which is imagery resting on a surface.
 */

type TileTone = 'light' | 'parchment' | 'dark';

const toneStyles = (tone: TileTone) => {
  switch (tone) {
    case 'dark':
      return { bgcolor: colors.surfaceTile1, color: colors.onDark };
    case 'parchment':
      return { bgcolor: colors.canvasParchment, color: colors.ink };
    default:
      return { bgcolor: colors.canvas, color: colors.ink };
  }
};

const Tile: React.FC<{ tone: TileTone; children: React.ReactNode }> = ({ tone, children }) => (
  <Box
    component="section"
    sx={{
      ...toneStyles(tone),
      // 80px of air inside every tile, tightening to 48px on small phones.
      py: { xs: 6, sm: 8, md: `${spacing.section}px` },
      px: 0,
    }}
  >
    <Container maxWidth="lg">{children}</Container>
  </Box>
);

/** Headline + one-line tagline + up to two pill CTAs — the tile's standard stack. */
const TileHeader: React.FC<{
  eyebrow?: string;
  title: string;
  tagline: string;
  tone: TileTone;
  align?: 'center' | 'left';
}> = ({ eyebrow, title, tagline, tone, align = 'center' }) => {
  const muted = tone === 'dark' ? colors.bodyMuted : colors.inkMuted48;
  return (
    <Box sx={{ textAlign: align, maxWidth: align === 'center' ? 780 : 620, mx: align === 'center' ? 'auto' : 0 }}>
      {eyebrow && (
        <Typography sx={{ ...type_.captionStrong, color: muted, mb: 1.5 }}>{eyebrow}</Typography>
      )}
      <Typography
        component="h2"
        sx={{ ...type_.displayLg, fontSize: { xs: 28, sm: 34, md: 40 }, mb: 2 }}
      >
        {title}
      </Typography>
      <Typography sx={{ ...type_.lead, fontSize: { xs: 19, sm: 24, md: 28 }, color: muted }}>
        {tagline}
      </Typography>
    </Box>
  );
};

const capabilities = [
  {
    title: 'One directory, every department',
    body: 'Search and filter what is actually open — free or paid, seats remaining, this week or next month. Registration is one tap, and your seat is held the moment you take it.',
  },
  {
    title: 'Payments a human approves',
    body: 'Pay by UPI or bank transfer and submit the reference. An organiser approves or rejects it — no student can mark their own payment as received. Unpaid holds are released after 15 minutes so seats never sit dead.',
  },
  {
    title: 'A waitlist that actually moves',
    body: 'When somebody cancels, the seat goes to whoever has been waiting longest — automatically, in order, with a notification. Nobody refreshes a page hoping to catch a cancellation.',
  },
  {
    title: 'Check-in at the gate in a second',
    body: 'Volunteers scan the signed ticket QR. Only assigned volunteers, hosts and department heads can scan, duplicates are rejected on the spot, and every scan is logged against the person who made it.',
  },
  {
    title: 'On-Duty letters, issued in a batch',
    body: 'The department approves the check-in log, and every attendee gets a signed PDF carrying a verification ID. Failed letters can be retried individually — nobody chases paperwork.',
  },
  {
    title: 'Verifiable by anyone holding the paper',
    body: 'Every certificate carries a QR and a verification ID that resolves to a public page. A professor can confirm a letter is genuine, and see if it has been revoked, without an account.',
  },
];

const journey = [
  {
    step: '01',
    title: 'Register',
    body: 'Browse the directory, take a seat, pay if the event charges. Your ticket appears immediately.',
  },
  {
    step: '02',
    title: 'Show your ticket',
    body: 'Your QR lives in your profile. It works offline, on a screenshot, and on paper.',
  },
  {
    step: '03',
    title: 'Get scanned',
    body: 'A volunteer scans you in at the gate. Your attendance is recorded against your name in that instant.',
  },
  {
    step: '04',
    title: 'Collect your OD',
    body: 'Once the department signs off the log, your On-Duty letter is generated and waiting to download.',
  },
];

export const LandingPage: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();

  usePageMeta({
    description: 'Department event registration, QR ticketing, gate check-in and automated On-Duty letters — one system, from the announcement to the paperwork.',
    og: { title: 'CampusFlow — Department events, end to end.' },
    canonical: true,
  });

  const primaryAction = () => navigate(user ? '/dashboard' : '/login');

  return (
    <Box sx={{ bgcolor: colors.canvas }}>
      {/* ---- global-nav ---- */}
      <Box
        component="header"
        sx={{
          position: 'sticky',
          top: 0,
          zIndex: 10,
          height: 44,
          bgcolor: colors.surfaceBlack,
          color: colors.onDark,
          display: 'flex',
          alignItems: 'center',
        }}
      >
        <Container maxWidth="lg" sx={{ display: 'flex', alignItems: 'center' }}>
          <Typography
            component={RouterLink}
            to="/"
            sx={{ ...type_.captionStrong, color: colors.onDark, textDecoration: 'none' }}
          >
            CampusFlow
          </Typography>
          <Box sx={{ flexGrow: 1 }} />
          <Typography
            component={RouterLink}
            to={user ? '/dashboard' : '/login'}
            sx={{ ...type_.navLink, color: colors.onDark, textDecoration: 'none' }}
          >
            {user ? 'Dashboard' : 'Sign in'}
          </Typography>
        </Container>
      </Box>

      {/* ---- hero: light tile ---- */}
      <Tile tone="light">
        <Box sx={{ textAlign: 'center', maxWidth: 860, mx: 'auto' }}>
          <Typography
            component="h1"
            sx={{
              ...type_.heroDisplay,
              fontSize: { xs: 34, sm: 40, md: 56 },
              mb: 2.5,
            }}
          >
            Department events, end to end.
          </Typography>
          <Typography
            sx={{
              ...type_.lead,
              fontSize: { xs: 19, sm: 24, md: 28 },
              color: colors.inkMuted48,
              maxWidth: 680,
              mx: 'auto',
              mb: 4,
            }}
          >
            Register, hold your ticket, get scanned at the gate, and collect a verified
            On-Duty letter. One system, from the announcement to the paperwork.
          </Typography>

          <Box sx={{ display: 'flex', gap: 1.5, justifyContent: 'center', flexWrap: 'wrap' }}>
            <Button variant="contained" size="large" onClick={primaryAction}>
              {user ? 'Go to dashboard' : 'Get started'}
            </Button>
            <Button
              variant="outlined"
              size="large"
              onClick={() => navigate(user ? '/events' : '/register')}
            >
              {user ? 'Browse events' : 'Create an account'}
            </Button>
          </Box>
        </Box>

        {/* The ticket mock. The one drop shadow in the system lives here — imagery
            resting on the tile surface. */}
        <Box
          sx={{
            mt: { xs: 6, md: 10 },
            mx: 'auto',
            maxWidth: 340,
            p: 4,
            borderRadius: `${radii.lg}px`,
            bgcolor: colors.canvasParchment,
            boxShadow: productShadow,
            textAlign: 'center',
          }}
        >
          <Typography sx={{ ...type_.microLegal, color: colors.inkMuted48, mb: 2 }}>
            CAMPUSFLOW TICKET
          </Typography>

          {/* A schematic QR, drawn rather than fetched — this is illustration, not a
              real ticket, and it must never look like one that could be scanned. */}
          <Box
            aria-hidden
            sx={{
              width: 132,
              height: 132,
              mx: 'auto',
              mb: 3,
              borderRadius: `${radii.sm}px`,
              background: `repeating-conic-gradient(${colors.ink} 0% 25%, ${colors.canvas} 0% 50%) 50% / 16px 16px`,
              opacity: 0.85,
            }}
          />

          <Typography sx={{ ...type_.bodyStrong, mb: 0.5 }}>Robotics Symposium</Typography>
          <Typography sx={{ ...type_.caption, color: colors.inkMuted48 }}>
            Seat confirmed · Main Auditorium
          </Typography>
        </Box>
      </Tile>

      {/* ---- capabilities: dark tile ---- */}
      <Tile tone="dark">
        <TileHeader
          tone="dark"
          eyebrow="What it does"
          title="Built for the day of the event, not the demo."
          tagline="Every part of this exists because something goes wrong at a real event without it."
        />

        <Grid container spacing={5} sx={{ mt: { xs: 2, md: 5 } }}>
          {capabilities.map((item) => (
            <Grid item xs={12} md={6} key={item.title}>
              <Typography sx={{ ...type_.tagline, mb: 1.5 }}>{item.title}</Typography>
              <Typography sx={{ ...type_.body, color: colors.bodyMuted }}>{item.body}</Typography>
            </Grid>
          ))}
        </Grid>
      </Tile>

      {/* ---- the student journey: parchment tile ---- */}
      <Tile tone="parchment">
        <TileHeader
          tone="parchment"
          eyebrow="For students"
          title="Four steps, and none of them are paperwork."
          tagline="From finding the event to holding the letter that excuses your attendance."
        />

        <Grid container spacing={4} sx={{ mt: { xs: 2, md: 5 } }}>
          {journey.map((item) => (
            <Grid item xs={12} sm={6} md={3} key={item.step}>
              <Typography sx={{ ...type_.captionStrong, color: colors.primary, mb: 1.5 }}>
                {item.step}
              </Typography>
              <Typography sx={{ ...type_.tagline, mb: 1 }}>{item.title}</Typography>
              <Typography sx={{ ...type_.caption, color: colors.inkMuted48 }}>
                {item.body}
              </Typography>
            </Grid>
          ))}
        </Grid>
      </Tile>

      {/* ---- integrity: light tile ---- */}
      <Tile tone="light">
        <TileHeader
          tone="light"
          eyebrow="For departments"
          title="An audit trail you can hand to anyone."
          tagline="Attendance is a claim about a student. It has to hold up when somebody asks."
        />

        <Grid container spacing={5} sx={{ mt: { xs: 2, md: 5 } }}>
          <Grid item xs={12} md={4}>
            <Typography sx={{ ...type_.tagline, mb: 1.5 }}>Signed tickets</Typography>
            <Typography sx={{ ...type_.body, color: colors.inkMuted48 }}>
              Every ticket carries an HMAC signature and is only scannable inside its own
              event's window. A forged or reused code is rejected before it reaches a record.
            </Typography>
          </Grid>
          <Grid item xs={12} md={4}>
            <Typography sx={{ ...type_.tagline, mb: 1.5 }}>Scoped authority</Typography>
            <Typography sx={{ ...type_.body, color: colors.inkMuted48 }}>
              Only assigned volunteers, hosts, co-hosts, coordinators and department heads can
              check students in — and each scan is stored against whoever performed it.
            </Typography>
          </Grid>
          <Grid item xs={12} md={4}>
            <Typography sx={{ ...type_.tagline, mb: 1.5 }}>Revocable letters</Typography>
            <Typography sx={{ ...type_.body, color: colors.inkMuted48 }}>
              An OD issued in error can be revoked, and the public verification page says so
              immediately — so a withdrawn letter cannot keep circulating on paper.
            </Typography>
          </Grid>
        </Grid>
      </Tile>

      {/* ---- closing: dark tile ---- */}
      <Tile tone="dark">
        <Box sx={{ textAlign: 'center', maxWidth: 720, mx: 'auto' }}>
          <Typography
            component="h2"
            sx={{ ...type_.displayLg, fontSize: { xs: 28, sm: 34, md: 40 }, mb: 2 }}
          >
            Start with your next event.
          </Typography>
          <Typography sx={{ ...type_.lead, fontSize: { xs: 19, md: 24 }, color: colors.bodyMuted, mb: 4 }}>
            Sign in with your college account and see what your department has open.
          </Typography>
          <Button variant="contained" size="large" onClick={primaryAction}>
            {user ? 'Go to dashboard' : 'Sign in'}
          </Button>
        </Box>
      </Tile>

      {/* ---- footer: parchment ---- */}
      <Box component="footer" sx={{ bgcolor: colors.canvasParchment, py: 8 }}>
        <Container maxWidth="lg">
          <Grid container spacing={4}>
            <Grid item xs={12} sm={4}>
              <Typography sx={{ ...type_.captionStrong, mb: 1.5 }}>Students</Typography>
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                <Link component={RouterLink} to="/events" sx={{ ...type_.finePrint }}>
                  Browse events
                </Link>
                <Link component={RouterLink} to="/student-registrations" sx={{ ...type_.finePrint }}>
                  My registrations
                </Link>
                <Link component={RouterLink} to="/student-ods" sx={{ ...type_.finePrint }}>
                  My OD letters
                </Link>
              </Box>
            </Grid>
            <Grid item xs={12} sm={4}>
              <Typography sx={{ ...type_.captionStrong, mb: 1.5 }}>Organisers</Typography>
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                <Link component={RouterLink} to="/organizer-dashboard" sx={{ ...type_.finePrint }}>
                  Organiser dashboard
                </Link>
                <Link component={RouterLink} to="/create-event" sx={{ ...type_.finePrint }}>
                  Create an event
                </Link>
                <Link component={RouterLink} to="/volunteer-scanner" sx={{ ...type_.finePrint }}>
                  Gate scanner
                </Link>
              </Box>
            </Grid>
            <Grid item xs={12} sm={4}>
              <Typography sx={{ ...type_.captionStrong, mb: 1.5 }}>Account</Typography>
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                <Link component={RouterLink} to="/login" sx={{ ...type_.finePrint }}>
                  Sign in
                </Link>
                <Link component={RouterLink} to="/register" sx={{ ...type_.finePrint }}>
                  Create an account
                </Link>
                <Link component={RouterLink} to="/profile" sx={{ ...type_.finePrint }}>
                  Profile
                </Link>
              </Box>
            </Grid>
          </Grid>

          <Typography
            sx={{
              ...type_.finePrint,
              color: colors.inkMuted48,
              textAlign: 'center',
              borderTop: '1px solid',
              borderColor: colors.hairline,
              mt: 6,
              pt: 4,
            }}
          >
            © {new Date().getFullYear()} CampusFlow. Department event management, ticketing and
            On-Duty automation.
          </Typography>
        </Container>
      </Box>
    </Box>
  );
};
