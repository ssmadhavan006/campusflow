interface GoogleTokenInfo {
  email?: string;
  email_verified?: string | boolean;
  name?: string;
  aud?: string;
}

const GOOGLE_VERIFY_TIMEOUT_MS = 5000;

export async function verifyGoogleIdToken(token: string): Promise<{ email: string; name: string }> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), GOOGLE_VERIFY_TIMEOUT_MS);

    let response: Response;
    try {
      response = await fetch(
        `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(token)}`,
        { signal: controller.signal }
      );
    } catch (err: any) {
      if (err.name === 'AbortError') {
        throw new Error('Timed out verifying Google token. Please try again.');
      }
      throw err;
    } finally {
      clearTimeout(timeout);
    }

    if (!response.ok) {
      const errPayload = await response.json().catch(() => ({}));
      throw new Error((errPayload as any).error_description || 'Failed to verify Google token.');
    }

    const payload = await response.json() as GoogleTokenInfo;

    if (!payload.email) {
      throw new Error('Google token does not contain email.');
    }

    const emailVerified = payload.email_verified === true || payload.email_verified === 'true';
    if (!emailVerified) {
      throw new Error('Google email is not verified.');
    }

    const expectedClientId = process.env.GOOGLE_CLIENT_ID;
    if (!expectedClientId || payload.aud !== expectedClientId) {
      throw new Error('Google token audience mismatch.');
    }

    return {
      email: payload.email,
      name: payload.name || 'SRM Student',
    };
  } catch (error: any) {
    throw new Error(error.message || 'Failed to verify Google token.');
  }
}
