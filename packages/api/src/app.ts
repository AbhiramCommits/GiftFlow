import cors from 'cors';
import express, { type Express, type Request, type Response } from 'express';
import type { AppDeps } from './deps';
import { errorHandler } from './middleware/errorHandler';
import { requestId } from './middleware/requestId';
import { requestLogging } from './middleware/requestLogging';
import { healthRouter } from './routes/health';
import { opsRouter } from './routes/ops';
import { ordersRouter } from './routes/orders';

export interface CreateAppOptions {
  /** Allowed CORS origins. Defaults to CORS_ORIGINS env or localhost dev. */
  corsOrigins?: string[];
}

function resolveCorsOrigins(options: CreateAppOptions): string[] {
  if (options.corsOrigins) return options.corsOrigins;
  const fromEnv = process.env.CORS_ORIGINS;
  if (fromEnv && fromEnv.trim().length > 0) {
    return fromEnv.split(',').map((s) => s.trim());
  }
  return ['http://localhost:5173'];
}

/**
 * Express app factory. Returning the app (rather than listening) lets Supertest
 * and the Cloud Run entrypoint share exactly the same wiring.
 */
export function createApp(deps: AppDeps, options: CreateAppOptions = {}): Express {
  const app = express();

  app.disable('x-powered-by');
  app.use(cors({ origin: resolveCorsOrigins(options) }));
  app.use(express.json({ limit: '1mb' }));
  app.use(requestId);
  app.use(requestLogging);

  app.use(healthRouter);
  app.use('/api/orders', ordersRouter(deps));
  app.use('/api/ops', opsRouter(deps));

  app.use((_req: Request, res: Response) => {
    res.status(404).json({ error: { code: 'not_found', message: 'Route not found' } });
  });

  app.use(errorHandler);

  return app;
}
