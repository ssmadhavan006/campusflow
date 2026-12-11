import React, { useState, useEffect } from 'react';
import { api } from '../../services/api';
import { usePageMeta } from '../../hooks/usePageMeta';
import { ODLetterItem } from '../../types/domain';
import { downloadProtectedFile } from '../../utils/download';
import { getErrorMessage } from '../../utils/errors';
import { LoadingScreen } from '../../components/common/LoadingScreen';
import { PaginationBar } from '../../components/common/PaginationBar';
import {
  Box,
  Typography,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Paper,
  Button,
  Alert,
  Chip,
} from '@mui/material';
import { GetApp as DownloadIcon } from '@mui/icons-material';

const ODS_PER_PAGE = 5;

export const StudentODs: React.FC = () => {
  usePageMeta({ title: 'My OD Letters' });
  const [ods, setOds] = useState<ODLetterItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const fetchODs = async (pageVal = 1) => {
    try {
      const res = await api.get(`/od/me?page=${pageVal}&limit=${ODS_PER_PAGE}`);
      setOds(res.data.data.odLetters);
      setTotal(res.data.data.total || 0);
      setPage(res.data.data.page || 1);
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to fetch OD letters.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchODs(1);
  }, []);

  const handleDownload = async (verificationId: string, eventTitle: string) => {
    setError(null);
    try {
      await downloadProtectedFile(
        `/od/download/${verificationId}`,
        `OD_${eventTitle.replace(/\s+/g, '_')}.pdf`
      );
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to download OD letter. Please try again.'));
    }
  };

  if (loading) {
    return <LoadingScreen />;
  }

  return (
    <Box>
      <Box mb={4}>
        <Typography variant="h4" sx={{ mb: 0.75 }}>
          My On-Duty Letters
        </Typography>
        <Typography variant="body2" color="text.secondary">
          Download PDF On-Duty credentials for completed events.
        </Typography>
      </Box>

      {error && <Alert severity="error" sx={{ mb: 3 }} onClose={() => setError(null)}>{error}</Alert>}

      {ods.length === 0 ? (
        <Box textAlign="center" py={6}>
          <Typography color="text.secondary">No approved On-Duty letters found.</Typography>
        </Box>
      ) : (
        <TableContainer component={Paper}>
          <Table>
            <TableHead>
              <TableRow>
                <TableCell>Event Name</TableCell>
                <TableCell>Event Date</TableCell>
                <TableCell>Duration</TableCell>
                <TableCell>Reference No</TableCell>
                <TableCell>Verification ID</TableCell>
                <TableCell>Approval Date</TableCell>
                <TableCell>Status</TableCell>
                <TableCell>Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {ods.map((od) => (
                <TableRow key={od.id}>
                  <TableCell>{od.registration.event.title}</TableCell>
                  <TableCell>{new Date(od.registration.event.date).toLocaleDateString()}</TableCell>
                  <TableCell>{od.registration.event.duration} mins</TableCell>
                  <TableCell>
                    <Typography variant="body2" sx={{ fontFamily: 'monospace' }}>
                      {od.referenceNumber || '—'}
                    </Typography>
                    {od.academicTerm && (
                      <Typography variant="caption" color="text.secondary" display="block">
                        {od.academicTerm}
                      </Typography>
                    )}
                  </TableCell>
                  <TableCell>
                    <Typography sx={{ fontFamily: 'monospace' }}>
                      {od.verificationId}
                    </Typography>
                  </TableCell>
                  <TableCell>{new Date(od.approvalTimestamp).toLocaleString()}</TableCell>
                  <TableCell>
                    <Chip
                      label={od.revoked ? 'Revoked' : 'Valid'}
                      color={od.revoked ? 'error' : 'success'}
                      size="small"
                    />
                  </TableCell>
                  <TableCell>
                    {od.revoked ? (
                      <Typography variant="caption" color="text.secondary">
                        {od.revocationReason ? `Revoked: ${od.revocationReason}` : 'Revoked'}
                      </Typography>
                    ) : (
                      <Button
                        variant="outlined"
                        size="small"
                        startIcon={<DownloadIcon />}
                        onClick={() => handleDownload(od.verificationId, od.registration.event.title)}
                      >
                        Download
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}

      <PaginationBar page={page} total={total} limit={ODS_PER_PAGE} onPageChange={fetchODs} />
    </Box>
  );
};
