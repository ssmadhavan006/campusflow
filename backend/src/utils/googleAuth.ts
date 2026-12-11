import { env } from '../config/env';
import { ServiceUnavailableError, UnauthorizedError } from './errors';

interface GoogleTokenInfo {
  email?: string;
  email_verified?: string | boolean;
  name?: string;
  aud?: string;
}

const GOOGLE_VERIFY_TIMEOUT_MS = 5000;

export async function verifyGoogleIdToken(token: string): Promise<{ email: string; name: string }> {
  if (!env.GOOGLE_CLIENT_ID) {
    throw new ServiceUnavailableError('Google sign-in is not configured for this deployment.');
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), GOOGLE_VERIFY_TIMEOUT_MS);

  let response: Response;
  try {
    response = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(token)}`,
      { signal: controller.signal }
    );
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new UnauthorizedError('Timed out verifying Google token. Please try again.');
    }
    throw new UnauthorizedError('Failed to verify Google token.');
  } finally {
    clearTimeout(timeout);
  }

  if (!response.ok) {
    const errPayload = (await response.json().catch(() => ({}))) as { error_description?: string };
    throw new UnauthorizedError(errPayload.error_description || 'Failed to verify Google token.');
  }

  const payload = (await response.json()) as GoogleTokenInfo;

  if (!payload.email) {
    throw new UnauthorizedError('Google token does not contain email.');
  }

  const emailVerified = payload.email_verified === true || payload.email_verified === 'true';
  if (!emailVerified) {
    throw new UnauthorizedError('Google email is not verified.');
  }

  const expectedClientId = env.GOOGLE_CLIENT_ID;
  if (!expectedClientId || payload.aud !== expectedClientId) {
    throw new UnauthorizedError('Google token audience mismatch.');
  }

  return {
    email: payload.email,
    name: payload.name || payload.email.split('@')[0] || 'Campus User',
  };
}
