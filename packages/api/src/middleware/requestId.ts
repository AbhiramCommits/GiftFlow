import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

/**
 * Attaches a request id to every request. Honours an inbound `x-request-id`
 * (useful for tracing across Cloud Run / Cloud Build) and echoes it back.
 */
export function requestId(req: Request, res: Response, next: NextFunction): void {
  const inbound = req.header('x-request-id');
  req.id = inbound && inbound.length > 0 ? inbound : randomUUID();
  res.setHeader('x-request-id', req.id);
  next();
}
