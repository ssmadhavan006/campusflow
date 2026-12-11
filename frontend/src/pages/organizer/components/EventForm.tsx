import React, { useState } from 'react';
import { getUploadUrl } from '../../../services/api';
import { getErrorMessage } from '../../../utils/errors';
import {
  Box,
  Card,
  CardContent,
  Grid,
  TextField,
  Button,
  Typography,
  Alert,
  CircularProgress,
  FormControlLabel,
  Checkbox,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
} from '@mui/material';

interface EventFormValues {
  title: string;
  description: string;
  date: string;
  registrationDeadline?: string;
  duration: number;
  location: string;
  category?: string;
  capacity: number;
  isPaid: boolean;
  price: number;
  clubId?: string;
  poster?: string;
}

interface EventFormProps {
  heading: string;
  subtitle?: React.ReactNode;
  submitLabel: string;
  initialValues: EventFormValues;
  existingPoster?: string | null;
  clubs?: { id: string; name: string }[];
  onCancel?: () => void;
  onSubmit: (values: EventFormValues) => Promise<void>;
}

const MAX_POSTER_BYTES = 5 * 1024 * 1024;

export const EventForm: React.FC<EventFormProps> = ({
  heading,
  subtitle,
  submitLabel,
  initialValues,
  existingPoster,
  clubs,
  onCancel,
  onSubmit,
}) => {
  const [title, setTitle] = useState(initialValues.title);
  const [description, setDescription] = useState(initialValues.description);
  const [date, setDate] = useState(initialValues.date);
  const [registrationDeadline, setRegistrationDeadline] = useState(initialValues.registrationDeadline ?? '');
  const [duration, setDuration] = useState(initialValues.duration);
  const [location, setLocation] = useState(initialValues.location);
  const [category, setCategory] = useState(initialValues.category ?? '');
  const [capacity, setCapacity] = useState(initialValues.capacity);
  const [isPaid, setIsPaid] = useState(initialValues.isPaid);
  const [price, setPrice] = useState(initialValues.price);
  const [clubId, setClubId] = useState(initialValues.clubId ?? '');
  const [poster, setPoster] = useState(initialValues.poster ?? '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > MAX_POSTER_BYTES) {
      setError('Image size must be less than 5MB.');
      return;
    }
    const reader = new FileReader();
    reader.onloadend = () => setPoster(reader.result as string);
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!date) {
      setError('Please select a valid date and time.');
      return;
    }

    setLoading(true);
    try {
      await onSubmit({
        title,
        description,
        date: new Date(date).toISOString(),
        registrationDeadline: registrationDeadline ? new Date(registrationDeadline).toISOString() : undefined,
        duration: Number(duration),
        location,
        category: category.trim() || undefined,
        capacity: Number(capacity),
        isPaid,
        price: isPaid ? Number(price) : 0,
        ...(clubId ? { clubId } : {}),
        ...(poster ? { poster } : {}),
      });
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to save event. Please check details.'));
    } finally {
      setLoading(false);
    }
  };

  const previewSrc = poster || (existingPoster ? getUploadUrl(existingPoster) : '');

  return (
    <Box maxWidth={700} mx="auto">
      <Box mb={3}>
        <Typography variant="h4" sx={{ fontWeight: 'bold', mb: subtitle ? 1 : 0 }}>
          {heading}
        </Typography>
        {subtitle && (
          <Typography variant="body2" color="text.secondary">
            {subtitle}
          </Typography>
        )}
      </Box>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      <Card>
        <CardContent sx={{ p: 3 }}>
          <form onSubmit={handleSubmit}>
            <TextField
              fullWidth
              label="Event Title"
              margin="normal"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              disabled={loading}
            />

            <TextField
              fullWidth
              label="Event Description"
              margin="normal"
              required
              multiline
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              disabled={loading}
            />

            <Grid container spacing={2}>
              <Grid item xs={12} sm={6}>
                <TextField
                  fullWidth
                  type="datetime-local"
                  label="Date & Time"
                  margin="normal"
                  required
                  InputLabelProps={{ shrink: true }}
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  disabled={loading}
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField
                  fullWidth
                  type="datetime-local"
                  label="Registration Deadline (Optional)"
                  margin="normal"
                  InputLabelProps={{ shrink: true }}
                  value={registrationDeadline}
                  onChange={(e) => setRegistrationDeadline(e.target.value)}
                  disabled={loading}
                />
              </Grid>
            </Grid>

            <Grid container spacing={2}>
              <Grid item xs={12} sm={4}>
                <TextField
                  fullWidth
                  type="number"
                  label="Duration (in minutes)"
                  margin="normal"
                  required
                  value={duration}
                  onChange={(e) => setDuration(Number(e.target.value))}
                  disabled={loading}
                />
              </Grid>
              <Grid item xs={12} sm={4}>
                <TextField
                  fullWidth
                  label="Location / Venue"
                  margin="normal"
                  required
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  disabled={loading}
                />
              </Grid>
              <Grid item xs={12} sm={4}>
                <TextField
                  fullWidth
                  label="Category (Optional)"
                  margin="normal"
                  placeholder="e.g. Workshop, Seminar"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  disabled={loading}
                />
              </Grid>
            </Grid>

            <TextField
              fullWidth
              type="number"
              label="Capacity / Seats"
              margin="normal"
              required
              value={capacity}
              onChange={(e) => setCapacity(Number(e.target.value))}
              disabled={loading}
            />

            {clubs && (
              <FormControl fullWidth margin="normal" required>
                <InputLabel>Organizing Department</InputLabel>
                <Select
                  value={clubId}
                  label="Organizing Department"
                  onChange={(e) => setClubId(e.target.value)}
                  disabled={loading || clubs.length <= 1}
                >
                  {clubs.map((club) => (
                    <MenuItem key={club.id} value={club.id}>
                      {club.name}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            )}

            <Box mt={2} mb={2}>
              <Typography variant="subtitle2" sx={{ mb: 1, fontWeight: 'bold' }}>
                Event Poster (Optional)
              </Typography>
              <Box display="flex" alignItems="center" gap={2} flexWrap="wrap">
                <Button variant="outlined" component="label" disabled={loading}>
                  Choose Image
                  <input type="file" accept="image/*" hidden onChange={handleFileChange} />
                </Button>
                {previewSrc && (
                  <Box
                    component="img"
                    src={previewSrc}
                    alt="Poster Preview"
                    sx={{
                      width: 120,
                      height: 120,
                      objectFit: 'cover',
                      borderRadius: 2,
                      border: '1px solid',
                      borderColor: 'divider',
                    }}
                  />
                )}
              </Box>
            </Box>

            <Box display="flex" alignItems="center" gap={2} mt={2}>
              <FormControlLabel
                control={
                  <Checkbox
                    checked={isPaid}
                    onChange={(e) => setIsPaid(e.target.checked)}
                    disabled={loading}
                  />
                }
                label="This is a Paid Event"
              />
              {isPaid && (
                <TextField
                  type="number"
                  label="Ticket Price (₹)"
                  size="small"
                  required
                  value={price}
                  onChange={(e) => setPrice(Number(e.target.value))}
                  disabled={loading}
                />
              )}
            </Box>

            <Box display="flex" gap={2} justifyContent="flex-end" mt={4}>
              {onCancel && (
                <Button variant="outlined" onClick={onCancel} disabled={loading}>
                  Cancel
                </Button>
              )}
              <Button
                type="submit"
                fullWidth={!onCancel}
                variant="contained"
                color="primary"
                size="large"
                disabled={loading}
              >
                {loading ? <CircularProgress size={24} color="inherit" /> : submitLabel}
              </Button>
            </Box>
          </form>
        </CardContent>
      </Card>
    </Box>
  );
};
