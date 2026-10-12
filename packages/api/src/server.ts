import { createApp } from './app';
import type { AppDeps } from './deps';
import { getFirestoreDb } from './db/firebase';
import { logger } from './logger';
import { createFirebaseTokenVerifier } from './middleware/auth';
import { FirestoreRepo } from './repos/firestoreRepo';
import { createAgentService } from './services/agentService';

const port = Number(process.env.PORT ?? 8080);

function buildDeps(): AppDeps {
  const repo = new FirestoreRepo(() => getFirestoreDb());
  return {
    repo,
    verifier: createFirebaseTokenVerifier(),
    agentService: createAgentService({
      repo,
      confidenceThreshold: process.env.CONFIDENCE_THRESHOLD
        ? Number(process.env.CONFIDENCE_THRESHOLD)
        : undefined,
      autoApproveCents: process.env.AUTO_APPROVE_CENTS
        ? Number(process.env.AUTO_APPROVE_CENTS)
        : undefined,
    }),
  };
}

const app = createApp(buildDeps());

const server = app.listen(port, () => {
  logger.info({ port }, 'GiftFlow API listening');
});

function shutdown(signal: string): void {
  logger.info({ signal }, 'shutting down');
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 10_000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
