import { cert, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';

let cachedApp: App | undefined;

/**
 * Lazily initialise firebase-admin. Nothing here runs at import time so the API
 * can boot and serve /healthz without credentials (important for local dev and
 * the Cloud Run health check).
 */
export function getFirebaseApp(): App {
  if (cachedApp) return cachedApp;
  const existing = getApps();
  if (existing.length > 0) {
    cachedApp = existing[0] as App;
    return cachedApp;
  }
  const projectId = process.env.FIREBASE_PROJECT_ID;
  const credentialsPath = process.env.GOOGLE_APPLICATION_CREDENTIALS;
  if (credentialsPath) {
    cachedApp = initializeApp({ credential: cert(credentialsPath), projectId });
  } else {
    cachedApp = initializeApp(projectId ? { projectId } : undefined);
  }
  return cachedApp;
}

export function getFirestoreDb(): Firestore {
  return getFirestore(getFirebaseApp());
}

export function getAuthAdmin(): Auth {
  return getAuth(getFirebaseApp());
}
