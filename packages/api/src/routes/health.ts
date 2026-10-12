import { Router } from 'express';
import { APP_VERSION } from '../version';

export const healthRouter = Router();

healthRouter.get('/healthz', (_req, res) => {
  res.status(200).json({
    status: 'ok',
    version: APP_VERSION,
    uptimeSec: Math.round(process.uptime() * 1000) / 1000,
  });
});
