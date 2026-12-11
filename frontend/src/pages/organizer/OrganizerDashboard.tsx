import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../services/api';
import { usePageMeta } from '../../hooks/usePageMeta';
import { EventSummary } from '../../types/domain';
import { getErrorMessage } from '../../utils/errors';
import { formatCurrency, formatStatus, getEventStatusColor } from '../../utils/format';
import { LoadingScreen } from '../../components/common/LoadingScreen';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Grid,
  Paper,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tabs,
  Typography,
} from '@mui/material';
import { Add as AddIcon } from '@mui/icons-material';

type StatusTab = 'ALL' | 'DRAFT' | 'PENDING' | 'LIVE' | 'COMPLETED';

export const OrganizerDashboard: React.FC = () => {
  usePageMeta({ title: 'Organizer Dashboard' });
  const [events, setEvents] = useState<EventSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<StatusTab>('ALL');

  useEffect(() => {
    const fetchEvents = async () => {
      try {
        const res = await api.get('/events?onlyManage=true&limit=100');
        setEvents(res.data.data.events || []);
      } catch (err) {
        setError(getErrorMessage(err, 'Failed to load managed events.'));
      } finally {
        setLoading(false);
      }
    };
    fetchEvents();
  }, []);

  if (loading) return <LoadingScreen />;

  const totalRegistrations = events.reduce((sum, e) => sum + (e._count?.registrations || 0), 0);
  const totalRevenue = events.reduce((sum, e) => sum + (e.revenueCollected || 0), 0);
  const totalWaitlisted = events.reduce((sum, e) => sum + (e.waitlistCount || 0), 0);
  const totalCheckedIn = events.reduce((sum, e) => sum + (e._count?.attendance || 0), 0);
  const attendanceRate = totalRegistrations > 0 ? Math.round((totalCheckedIn / totalRegistrations) * 100) : 0;

  const filteredEvents = events.filter((e) => {
    if (tab === 'DRAFT') return e.status === 'DRAFT' || e.status === 'REJECTED';
    if (tab === 'PENDING') return e.status === 'PENDING_APPROVAL';
    if (tab === 'LIVE') return e.status === 'APPROVED' || e.status === 'REGISTRATION_CLOSED' || e.status === 'ONGOING';
    if (tab === 'COMPLETED')
      return e.status === 'COMPLETED' || e.status === 'ATTENDANCE_VERIFIED' || e.status === 'OD_GENERATED';
    return true;
  });

  return (
    <Box>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 2, mb: 4 }}>
        <Box>
          <Typography variant="h4" sx={{ mb: 0.75 }}>
            Organizer Events
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Open an event workspace to manage registrants, attendance, volunteers, announcements, and reports.
          </Typography>
        </Box>
        <Button variant="contained" startIcon={<AddIcon />} component={Link} to="/create-event">
          Create Event
        </Button>
      </Box>

      <Grid container spacing={3} mb={4}>
        <Grid item xs={12} sm={6} md={3}>
          <Card>
            <CardContent>
              <Typography variant="caption" color="text.secondary">Total Registered</Typography>
              <Typography variant="h4" sx={{ mt: 0.5 }}>{totalRegistrations}</Typography>
            </CardContent>
          </Card>
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <Card>
            <CardContent>
              <Typography variant="caption" color="text.secondary">Confirmed Revenue</Typography>
              <Typography variant="h4" sx={{ mt: 0.5 }}>{formatCurrency(totalRevenue)}</Typography>
            </CardContent>
          </Card>
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <Card>
            <CardContent>
              <Typography variant="caption" color="text.secondary">Waitlisted</Typography>
              <Typography variant="h4" sx={{ mt: 0.5 }}>{totalWaitlisted}</Typography>
            </CardContent>
          </Card>
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <Card>
            <CardContent>
              <Typography variant="caption" color="text.secondary">Check-in Rate</Typography>
              <Typography variant="h4" sx={{ mt: 0.5 }}>{attendanceRate}%</Typography>
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      {error && (
        <Alert severity="error" sx={{ mb: 3 }} onClose={() => setError(null)}>
          {error}
        </Alert>
      )}

      <Box sx={{ borderBottom: 1, borderColor: 'divider', mb: 3 }}>
        <Tabs value={tab} onChange={(_, val) => setTab(val)}>
          <Tab value="ALL" label={`All (${events.length})`} />
          <Tab value="DRAFT" label="Drafts" />
          <Tab value="PENDING" label="Pending Approval" />
          <Tab value="LIVE" label="Live & Upcoming" />
          <Tab value="COMPLETED" label="Completed & OD" />
        </Tabs>
      </Box>

      {filteredEvents.length === 0 ? (
        <Box sx={{ textAlign: 'center', py: 6 }}>
          <Typography color="text.secondary">No events match this status filter.</Typography>
        </Box>
      ) : (
        <TableContainer component={Paper}>
          <Table>
            <TableHead>
              <TableRow>
                <TableCell>Event</TableCell>
                <TableCell>Date</TableCell>
                <TableCell>Department</TableCell>
                <TableCell>Registrations</TableCell>
                <TableCell>Attendance</TableCell>
                <TableCell>Revenue</TableCell>
                <TableCell>Status</TableCell>
                <TableCell align="right">Workspace</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {filteredEvents.map((event) => {
                const regsCount = event._count?.registrations || 0;
                const checkedIn = event._count?.attendance || 0;
                const revenue = event.revenueCollected || 0;
                return (
                  <TableRow key={event.id}>
                    <TableCell>
                      <Typography variant="body2" sx={{ fontWeight: 600 }}>
                        {event.title}
                      </Typography>
                    </TableCell>
                    <TableCell>{new Date(event.date).toLocaleDateString()}</TableCell>
                    <TableCell>{event.club.name}</TableCell>
                    <TableCell>
                      {regsCount} / {event.capacity}
                      {(event.waitlistCount || 0) > 0 && (
                        <Typography variant="caption" display="block" color="text.secondary">
                          {event.waitlistCount} waitlisted
                        </Typography>
                      )}
                    </TableCell>
                    <TableCell>{checkedIn} scanned</TableCell>
                    <TableCell>{event.isPaid ? formatCurrency(revenue) : 'Free'}</TableCell>
                    <TableCell>
                      <Chip label={formatStatus(event.status)} color={getEventStatusColor(event.status)} size="small" />
                    </TableCell>
                    <TableCell align="right">
                      <Button
                        size="small"
                        variant="outlined"
                        component={Link}
                        to={`/organizer/events/${event.id}`}
                      >
                        Manage
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </TableContainer>
      )}
    </Box>
  );
};
