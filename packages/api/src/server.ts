import { createApp } from './app';
import type { AppDeps } from './deps';
import { getFirestoreDb } from './db/firebase';
import { logger } from './logger';
import { createFirebaseTokenVerifier } from './middleware/auth';
import { FirestoreRepo } from './repos/firestoreRepo';

const port = Number(process.env.PORT ?? 8080);

function buildDeps(): AppDeps {
  return {
    repo: new FirestoreRepo(() => getFirestoreDb()),
    verifier: createFirebaseTokenVerifier(),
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
