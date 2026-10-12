import type { Request } from 'express';
import { BadRequestError } from '../domain/errors';

/** Reads a path parameter, guarding against the `string | undefined` widening. */
export function pathParam(req: Request, name: string): string {
  const value = req.params[name];
  if (!value) throw new BadRequestError(`Missing path parameter: ${name}`);
  return value;
}
