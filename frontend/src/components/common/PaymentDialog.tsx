import React, { useState } from 'react';
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Typography,
  Box,
  Button,
  Alert,
  TextField,
  CircularProgress,
  IconButton,
  Tooltip,
} from '@mui/material';
import { ContentCopy as CopyIcon, Check as CheckIcon } from '@mui/icons-material';
import { radii, type as type_ } from '../../theme/tokens';

interface PaymentDialogProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (reference: string) => Promise<void>;
  amount: number;
  /** Shown in the dialog so the student knows what they are paying for. */
  eventTitle?: string;
}

const env = (import.meta as any).env;

/**
 * The institution's collection details, supplied at deploy time.
 *
 * These are per-deployment, not per-event: a college collects into one account. They
 * are read from the build environment rather than hardcoded so a real deployment does
 * not ship someone else's account number — if they are absent the dialog says so
 * plainly instead of showing a plausible-looking fake.
 */
const payment = {
  upiId: env.VITE_PAYMENT_UPI_ID as string | undefined,
  payeeName: (env.VITE_PAYMENT_PAYEE_NAME as string | undefined) || 'CampusFlow',
  bankName: env.VITE_PAYMENT_BANK_NAME as string | undefined,
  accountNumber: env.VITE_PAYMENT_ACCOUNT_NUMBER as string | undefined,
  ifsc: env.VITE_PAYMENT_IFSC as string | undefined,
};

const hasUpi = Boolean(payment.upiId);
const hasBank = Boolean(payment.bankName && payment.accountNumber && payment.ifsc);

/** A labelled value with a copy button — account numbers should never be retyped. */
const CopyRow: React.FC<{ label: string; value: string }> = ({ label, value }) => {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard access can be denied; the value is on screen either way.
    }
  };

  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, py: 0.75 }}>
      <Typography sx={{ ...type_.caption, minWidth: 96 }} color="text.secondary">
        {label}
      </Typography>
      <Typography sx={{ ...type_.bodyStrong, flexGrow: 1, wordBreak: 'break-all' }}>
        {value}
      </Typography>
      <Tooltip title={copied ? 'Copied' : `Copy ${label.toLowerCase()}`}>
        <IconButton size="small" onClick={copy} aria-label={`Copy ${label}`}>
          {copied ? <CheckIcon sx={{ fontSize: 16 }} /> : <CopyIcon sx={{ fontSize: 16 }} />}
        </IconButton>
      </Tooltip>
    </Box>
  );
};

export const PaymentDialog: React.FC<PaymentDialogProps> = ({
  open,
  onClose,
  onSubmit,
  amount,
  eventTitle,
}) => {
  const [paymentRef, setPaymentRef] = useState('');
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [paymentLoading, setPaymentLoading] = useState(false);

  const handleSubmit = async () => {
    const trimmed = paymentRef.trim();
    if (trimmed.length < 5) {
      setPaymentError('Enter the transaction reference from your payment app or bank.');
      return;
    }
    setPaymentError(null);
    setPaymentLoading(true);
    try {
      await onSubmit(trimmed);
      setPaymentRef('');
      onClose();
    } catch (err: any) {
      setPaymentError(err.response?.data?.message || 'Could not submit your reference.');
    } finally {
      setPaymentLoading(false);
    }
  };

  const upiLink = payment.upiId
    ? `upi://pay?pa=${encodeURIComponent(payment.upiId)}&pn=${encodeURIComponent(
        payment.payeeName
      )}&am=${amount.toFixed(2)}&cu=INR`
    : undefined;

  return (
    <Dialog open={open} onClose={paymentLoading ? undefined : onClose} maxWidth="sm" fullWidth>
      <DialogTitle>Pay and submit your reference</DialogTitle>

      <DialogContent>
        <Typography sx={{ ...type_.body, mb: 3 }} color="text.secondary">
          Pay ₹{amount.toFixed(2)}
          {eventTitle ? ` for ${eventTitle}` : ''}, then enter the transaction reference below.
          An organiser verifies it before your seat is confirmed — your registration is held
          until then.
        </Typography>

        {!hasUpi && !hasBank && (
          <Alert severity="warning" sx={{ mb: 3 }}>
            Payment details have not been configured for this deployment. Ask the event
            organiser how to pay, then enter the reference below.
          </Alert>
        )}

        {hasUpi && (
          <Box
            sx={{
              p: 2.5,
              mb: 2,
              borderRadius: `${radii.md}px`,
              border: '1px solid',
              borderColor: 'divider',
            }}
          >
            <Typography sx={{ ...type_.captionStrong, mb: 1 }}>UPI</Typography>
            <CopyRow label="UPI ID" value={payment.upiId!} />
            {upiLink && (
              <Button
                href={upiLink}
                variant="outlined"
                size="small"
                sx={{ mt: 1.5 }}
                // Opening a upi:// link only works on a device with a UPI app installed.
                rel="noopener"
              >
                Open in a UPI app
              </Button>
            )}
          </Box>
        )}

        {hasBank && (
          <Box
            sx={{
              p: 2.5,
              mb: 2,
              borderRadius: `${radii.md}px`,
              border: '1px solid',
              borderColor: 'divider',
            }}
          >
            <Typography sx={{ ...type_.captionStrong, mb: 1 }}>Bank transfer</Typography>
            <CopyRow label="Bank" value={payment.bankName!} />
            <CopyRow label="Account" value={payment.accountNumber!} />
            <CopyRow label="IFSC" value={payment.ifsc!} />
          </Box>
        )}

        {paymentError && (
          <Alert severity="error" sx={{ mb: 2 }}>
            {paymentError}
          </Alert>
        )}

        <TextField
          fullWidth
          label="Transaction reference"
          required
          value={paymentRef}
          onChange={(e) => setPaymentRef(e.target.value)}
          disabled={paymentLoading}
          placeholder="UPI Ref No / bank transaction ID"
          helperText="Copy this from your payment app or bank statement. It must match the payment you made."
          sx={{ mt: 1 }}
        />
      </DialogContent>

      <DialogActions>
        <Button onClick={onClose} disabled={paymentLoading} variant="text">
          Cancel
        </Button>
        <Button onClick={handleSubmit} variant="contained" disabled={paymentLoading}>
          {paymentLoading ? <CircularProgress size={20} color="inherit" /> : 'Submit reference'}
        </Button>
      </DialogActions>
    </Dialog>
  );
};
