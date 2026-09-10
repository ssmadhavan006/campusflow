import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import path from 'path';
import helmet from 'helmet';
import { env } from './config/env';
import { errorHandler } from './middleware/error.middleware';

import authRoutes from './modules/auth/auth.router';
import userRoutes from './modules/users/users.router';
import clubRoutes from './modules/clubs/clubs.router';
import eventRoutes from './modules/events/events.router';
import registrationRoutes from './modules/registrations/registrations.router';
import attendanceRoutes from './modules/attendance/attendance.router';
import odRoutes from './modules/od/od.router';
import adminRoutes from './modules/admin/admin.router';

import { authenticate, authenticateStatic } from './middleware/auth.middleware';

const app = express();

// Trusts exactly one hop (the nginx reverse proxy in front of this service — see
// frontend/nginx.conf, which sets X-Forwarded-For to $proxy_add_x_forwarded_for so the
// client cannot spoof it). Only correct if nginx (or an equivalent single proxy) is the
// sole hop between clients and this server; re-check if the deployment topology changes.
app.set('trust proxy', 1);

app.use(helmet({
  crossOriginResourcePolicy: { policy: "cross-origin" }
}));

app.use(cors({
  origin: (origin, callback) => {
    if (!origin || env.ALLOWED_ORIGINS.includes(origin)) {
      callback(null, true);
    } else {
      callback(new Error('Not allowed by CORS'));
    }
  },
  credentials: true,
}));
// Event create/update requests carry a base64-encoded poster image in the JSON body and need a
// much larger limit than the rest of the API, which only ever exchanges small JSON payloads.
// Scoping the 10mb limit to just those two routes keeps every other endpoint's worst-case body
// buffering small (see AUDIT_REPORT.md ISSUE-022).
const defaultJsonParser = express.json({ limit: '256kb' });
const eventPosterJsonParser = express.json({ limit: '10mb' });
app.use((req, res, next) => {
  const isEventPosterRoute = /^\/api\/events\/?[^/]*$/.test(req.path) && (req.method === 'POST' || req.method === 'PUT');
  return isEventPosterRoute ? eventPosterJsonParser(req, res, next) : defaultJsonParser(req, res, next);
});
app.use(cookieParser());

app.use('/uploads', authenticateStatic, express.static(path.resolve(env.UPLOAD_DIR)));

app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/clubs', clubRoutes);
app.use('/api/events', eventRoutes);
app.use('/api/registrations', registrationRoutes);
app.use('/api/attendance', attendanceRoutes);
app.use('/api/od', odRoutes);
app.use('/api/admin', adminRoutes);

app.get('/health', (req, res) => {
  res.status(200).json({ status: 'ok', timestamp: new Date() });
});

app.use('*', (req, res) => {
  res.status(404).json({ status: 'fail', message: `Route ${req.originalUrl} not found` });
});

app.use(errorHandler);

export default app;
