import type { NextFunction, Request, Response } from 'express';
import { logger } from '../logger';

function traceIdFromHeader(header: string | undefined): string | undefined {
  if (!header) return undefined;
  const trace = header.split('/')[0];
  return trace && trace.length > 0 ? trace : undefined;
}

/**
 * Emits one structured JSON line per request on `finish` with the fields the
 * Cloud Logging console is queried on: severity, message, requestId, route,
 * latencyMs — plus the Cloud Trace id so logs correlate with traces.
 */
export function requestLogging(req: Request, res: Response, next: NextFunction): void {
  const start = process.hrtime.bigint();
  const traceId = traceIdFromHeader(req.header('x-cloud-trace-context'));
  const projectId = process.env.FIREBASE_PROJECT_ID;

  res.on('finish', () => {
    const latencyMs = Number(process.hrtime.bigint() - start) / 1_000_000;
    const route = req.route?.path ?? req.path;
    const payload: Record<string, unknown> = {
      requestId: req.id,
      route,
      method: req.method,
      statusCode: res.statusCode,
      latencyMs: Math.round(latencyMs * 1000) / 1000,
      uid: req.user?.uid,
    };
    if (traceId && projectId) {
      payload['logging.googleapis.com/trace'] = `projects/${projectId}/traces/${traceId}`;
    }

    if (res.statusCode >= 500) {
      logger.error(payload, 'request.failed');
    } else if (res.statusCode >= 400) {
      logger.warn(payload, 'request.completed.client_error');
    } else {
      logger.info(payload, 'request.completed');
    }
  });
  next();
}
