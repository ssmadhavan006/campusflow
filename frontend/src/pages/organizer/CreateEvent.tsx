import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../services/api';
import { usePageMeta } from '../../hooks/usePageMeta';
import { getErrorMessage } from '../../utils/errors';
import { LoadingScreen } from '../../components/common/LoadingScreen';
import { EventForm } from './components/EventForm';
import { Alert, Box } from '@mui/material';

export const CreateEvent: React.FC = () => {
  usePageMeta({ title: 'Create Event' });
  const navigate = useNavigate();
  const [clubs, setClubs] = useState<{ id: string; name: string }[]>([]);
  const [fetchingClubs, setFetchingClubs] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchClubs = async () => {
      try {
        const res = await api.get('/clubs');
        setClubs(res.data.data.clubs || []);
      } catch (err) {
        setError(getErrorMessage(err, 'Failed to load departments.'));
      } finally {
        setFetchingClubs(false);
      }
    };
    fetchClubs();
  }, []);

  if (fetchingClubs) {
    return <LoadingScreen />;
  }

  if (error) {
    return (
      <Box maxWidth={700} mx="auto">
        <Alert severity="error">{error}</Alert>
      </Box>
    );
  }

  return (
    <EventForm
      heading="Create New Event"
      submitLabel="Create Event (Save as Draft)"
      clubs={clubs}
      initialValues={{
        title: '',
        description: '',
        date: '',
        registrationDeadline: '',
        duration: 60,
        location: '',
        category: '',
        capacity: 50,
        isPaid: false,
        price: 0,
        clubId: clubs[0]?.id || '',
      }}
      onSubmit={async (values) => {
        await api.post('/events', values);
        navigate('/organizer-dashboard');
      }}
    />
  );
};
