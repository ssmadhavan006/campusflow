import React, { useState, useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../../services/api';
import { usePageMeta } from '../../hooks/usePageMeta';
import { EventDetailData } from '../../types/domain';
import { getErrorMessage } from '../../utils/errors';
import { toLocalDateTimeInput } from '../../utils/format';
import { LoadingScreen } from '../../components/common/LoadingScreen';
import { EventForm } from './components/EventForm';
import { Alert, Box } from '@mui/material';

export const EditEvent: React.FC = () => {
  usePageMeta({ title: 'Edit Event' });
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [event, setEvent] = useState<EventDetailData | null>(null);
  const [fetchingEvent, setFetchingEvent] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchEvent = async () => {
      try {
        const res = await api.get(`/events/${id}`);
        setEvent(res.data.data.event);
      } catch (err) {
        setError(getErrorMessage(err, 'Failed to fetch event details.'));
      } finally {
        setFetchingEvent(false);
      }
    };
    fetchEvent();
  }, [id]);

  if (fetchingEvent) {
    return <LoadingScreen />;
  }

  if (error || !event) {
    return (
      <Box maxWidth={700} mx="auto">
        <Alert severity="error">{error || 'Event not found.'}</Alert>
      </Box>
    );
  }

  return (
    <EventForm
      heading="Edit Event Details"
      subtitle={
        <>
          Update event details for department: <strong>{event.club.name}</strong>
        </>
      }
      submitLabel="Save Changes"
      existingPoster={event.poster}
      initialValues={{
        title: event.title,
        description: event.description,
        date: toLocalDateTimeInput(event.date),
        registrationDeadline: event.registrationDeadline ? toLocalDateTimeInput(event.registrationDeadline) : '',
        duration: event.duration,
        location: event.location,
        category: event.category || '',
        capacity: event.capacity,
        isPaid: event.isPaid,
        price: Number(event.price),
      }}
      onCancel={() => navigate(`/organizer/events/${id}`)}
      onSubmit={async (values) => {
        await api.put(`/events/${id}`, {
          ...values,
          registrationDeadline: values.registrationDeadline || null,
          category: values.category || null,
        });
        navigate(`/organizer/events/${id}`);
      }}
    />
  );
};
