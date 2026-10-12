import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { ForbiddenError, UnauthorizedError } from '../domain/errors';
import { getAuthAdmin } from '../db/firebase';
import type { AuthUser, Role } from '../domain/types';

export interface VerifiedToken {
  uid: string;
  email?: string;
  role?: string;
}

export interface TokenVerifier {
  verify(token: string): Promise<VerifiedToken>;
}

function normalizeRole(role: unknown): Role {
  return role === 'staff' ? 'staff' : 'customer';
}

/** Production verifier backed by firebase-admin. Initialises lazily. */
export function createFirebaseTokenVerifier(): TokenVerifier {
  return {
    async verify(token: string): Promise<VerifiedToken> {
      const decoded = await getAuthAdmin().verifyIdToken(token);
      return {
        uid: decoded.uid,
        email: decoded.email,
        role: typeof decoded.role === 'string' ? decoded.role : undefined,
      };
    },
  };
}

export function requireAuth(verifier: TokenVerifier): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction): void => {
    void (async () => {
      const header = req.header('authorization');
      if (!header || !header.toLowerCase().startsWith('bearer ')) {
        next(new UnauthorizedError('Missing bearer token'));
        return;
      }
      const token = header.slice('bearer '.length).trim();
      try {
        const verified = await verifier.verify(token);
        const user: AuthUser = {
          uid: verified.uid,
          email: verified.email ?? '',
          role: normalizeRole(verified.role),
        };
        req.user = user;
        next();
      } catch {
        next(new UnauthorizedError('Invalid or expired token'));
      }
    })();
  };
}

export function requireStaff(req: Request, _res: Response, next: NextFunction): void {
  if (!req.user) {
    next(new UnauthorizedError());
    return;
  }
  if (req.user.role !== 'staff') {
    next(new ForbiddenError('Staff role required'));
    return;
  }
  next();
}
