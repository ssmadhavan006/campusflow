import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const nodeEnv = process.env.NODE_ENV || 'development';

export const env = {
  IS_PRODUCTION: nodeEnv === 'production',
  IS_TEST: nodeEnv === 'test',
  IS_DEVELOPMENT: nodeEnv === 'development',
  PORT: parseInt(process.env.PORT || '5000', 10),
  JWT_SECRET: process.env.JWT_SECRET || 'super_secret_access_token_key_12345',
  QR_SECRET: process.env.QR_SECRET || 'super_secret_qr_generation_key_12345',
  DISABLE_AUTO_OD_GENERATION: process.env.DISABLE_AUTO_OD_GENERATION === 'true',
  UPLOAD_DIR: process.env.UPLOAD_DIR || 'uploads',
  ALLOWED_ORIGINS: process.env.ALLOWED_ORIGINS
    ? process.env.ALLOWED_ORIGINS.split(',').map((origin) => origin.trim())
    : ['http://localhost:5173'],
  FRONTEND_URL: process.env.FRONTEND_URL || 'http://localhost:5173',
  GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID || '',
  SMTP_HOST: process.env.SMTP_HOST || '',
  SMTP_PORT: parseInt(process.env.SMTP_PORT || '587', 10),
  SMTP_USER: process.env.SMTP_USER || '',
  SMTP_PASS: process.env.SMTP_PASS || '',
  SMTP_FROM: process.env.SMTP_FROM || 'no-reply@campusflow.com',
  // Comma-separated emails bootstrapped as ADMIN on first registration/seed only.
  ADMIN_EMAILS: (process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean),
};

if (env.IS_PRODUCTION) {
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET === 'super_secret_access_token_key_12345') {
    throw new Error('JWT_SECRET must be configured with a secure value in production');
  }
  if (!process.env.QR_SECRET || process.env.QR_SECRET === 'super_secret_qr_generation_key_12345') {
    throw new Error('QR_SECRET must be configured with a secure value in production');
  }
  if (!process.env.SMTP_HOST) {
    console.warn('[ENV WARNING] SMTP_HOST is not set; outbound email and password reset will fail in production.');
  }
} else if (!env.IS_TEST) {
  if (!process.env.JWT_SECRET) {
    console.warn('[ENV WARNING] JWT_SECRET is not set. Using default development secret.');
  }
  if (!process.env.QR_SECRET) {
    console.warn('[ENV WARNING] QR_SECRET is not set. Using default development secret.');
  }
  if (!process.env.FRONTEND_URL) {
    console.warn('[ENV WARNING] FRONTEND_URL is not set. Using default development URL.');
  }
}
