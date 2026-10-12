import { createApp } from '../app';
import type { AppDeps } from '../deps';
import { InMemoryRepo } from '../repos/inMemoryRepo';
import type { TokenVerifier } from '../middleware/auth';

interface FakeIdentity {
  uid: string;
  email: string;
  role?: string;
}

const TOKENS: Record<string, FakeIdentity> = {
  'token-ava': { uid: 'u_ava', email: 'ava@example.com' },
  'token-ben': { uid: 'u_ben', email: 'ben@example.com' },
  'token-staff': { uid: 'u_staff', email: 'staff@giftflow.example', role: 'staff' },
};

export const fakeVerifier: TokenVerifier = {
  async verify(token: string) {
    const identity = TOKENS[token];
    if (!identity) throw new Error('invalid token');
    return identity;
  },
};

export function buildTestApp(deps?: Partial<AppDeps>): { app: ReturnType<typeof createApp>; repo: InMemoryRepo } {
  const repo = new InMemoryRepo();
  const app = createApp({ repo, verifier: fakeVerifier, ...deps } as AppDeps);
  return { app, repo };
}
