import { initializeApp, type FirebaseApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, type Auth } from 'firebase/auth';

const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY ?? 'demo-api-key',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN ?? 'giftflow-local.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID ?? 'giftflow-local',
  appId: import.meta.env.VITE_FIREBASE_APP_ID ?? 'demo-app-id',
};

let cachedApp: FirebaseApp | undefined;
let cachedAuth: Auth | undefined;

/** Lazily initialise Firebase. Points at the Auth emulator in local dev. */
export function getFirebaseAuth(): Auth {
  if (cachedAuth) return cachedAuth;
  cachedApp = initializeApp(config);
  cachedAuth = getAuth(cachedApp);
  if (import.meta.env.VITE_USE_EMULATORS === 'true') {
    connectAuthEmulator(cachedAuth, 'http://localhost:9099', { disableWarnings: true });
  }
  return cachedAuth;
}
