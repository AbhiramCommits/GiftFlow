import { Router } from 'express';
import { APP_VERSION } from '../version';

export const healthRouter = Router();

// Firebase Hosting only forwards /api/**, and Cloud Run keeps /healthz for itself.
healthRouter.get(['/healthz', '/api/healthz'], (_req, res) => {
  res.status(200).json({
    status: 'ok',
    version: APP_VERSION,
    uptimeSec: Math.round(process.uptime() * 1000) / 1000,
  });
});
