import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import path from 'path';
import helmet from 'helmet';
import { env } from './config/env';
import { errorHandler } from './middleware/error.middleware';
import { corsOriginValidator } from './utils/cors';

import authRoutes from './modules/auth/auth.router';
import userRoutes from './modules/users/users.router';
import clubRoutes from './modules/clubs/clubs.router';
import eventRoutes from './modules/events/events.router';
import registrationRoutes from './modules/registrations/registrations.router';
import attendanceRoutes from './modules/attendance/attendance.router';
import odRoutes from './modules/od/od.router';
import adminRoutes from './modules/admin/admin.router';

const app = express();

// Trusts one hop (nginx reverse proxy in frontend/nginx.conf sets X-Forwarded-For).
app.set('trust proxy', 1);

app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
}));

app.use(cors({
  origin: corsOriginValidator,
  credentials: true,
}));

// Event create/update requests carry base64 poster images; keep all other endpoints bounded at 256kb.
const defaultJsonParser = express.json({ limit: '256kb' });
const eventPosterJsonParser = express.json({ limit: '10mb' });
app.use((req, res, next) => {
  const isEventPosterRoute = /^\/api\/events\/?[^/]*$/.test(req.path) && (req.method === 'POST' || req.method === 'PUT');
  return isEventPosterRoute ? eventPosterJsonParser(req, res, next) : defaultJsonParser(req, res, next);
});
app.use(cookieParser());

// Only public event posters are exposed via static files; private OD PDFs go through /api/od/download.
app.use('/uploads/posters', express.static(path.resolve(env.UPLOAD_DIR, 'posters')));

app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/clubs', clubRoutes);
app.use('/api/events', eventRoutes);
app.use('/api/registrations', registrationRoutes);
app.use('/api/attendance', attendanceRoutes);
app.use('/api/od', odRoutes);
app.use('/api/admin', adminRoutes);

app.get('/health', (_req, res) => {
  res.status(200).json({ status: 'ok', timestamp: new Date() });
});

app.use('*', (req, res) => {
  res.status(404).json({ status: 'fail', message: `Route ${req.originalUrl} not found` });
});

app.use(errorHandler);

export default app;
