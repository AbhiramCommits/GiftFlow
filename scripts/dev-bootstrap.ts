import { buildSeedDataset } from './lib/seedData';

/**
 * Provisions the local emulator with a staff user (role: "staff" custom claim),
 * a customer user, and the seeded orders/issues so the ops console is usable
 * immediately. Requires the Firebase emulators to be running.
 */
async function main(): Promise<void> {
  process.env.FIREBASE_AUTH_EMULATOR_HOST ??= 'localhost:9099';
  process.env.FIRESTORE_EMULATOR_HOST ??= 'localhost:8088';

  const { getFirebaseApp, getFirestoreDb } = await import('../packages/api/src/db/firebase');
  const { COLLECTIONS } = await import('../packages/api/src/domain/collections');
  const { getAuth } = await import('firebase-admin/auth');

  const auth = getAuth(getFirebaseApp());

  async function ensureUser(email: string, password: string, role: 'customer' | 'staff'): Promise<string> {
    try {
      const created = await auth.createUser({ email, password, emailVerified: true });
      await auth.setCustomUserClaims(created.uid, { role });
      return created.uid;
    } catch (error) {
      const code = (error as { code?: string }).code;
      if (code === 'auth/uid-already-exists' || code === 'auth/email-already-exists') {
        const existing = await auth.getUserByEmail(email);
        await auth.setCustomUserClaims(existing.uid, { role });
        return existing.uid;
      }
      throw error;
    }
  }

  const staffUid = await ensureUser('staff@giftflow.example', 'staffpass123', 'staff');
  const customerUid = await ensureUser('ava@example.com', 'customer123', 'customer');

  const db = getFirestoreDb();
  const dataset = buildSeedDataset();
  const batch = db.batch();
  for (const user of dataset.users) {
    if (user.uid === 'u_staff') continue;
    batch.set(db.collection(COLLECTIONS.users).doc(user.uid), user);
  }
  for (const order of dataset.orders) batch.set(db.collection(COLLECTIONS.orders).doc(order.id), order);
  for (const issue of dataset.issues) batch.set(db.collection(COLLECTIONS.issues).doc(issue.id), issue);
  for (const run of dataset.agentRuns) batch.set(db.collection(COLLECTIONS.agentRuns).doc(run.id), run);
  await batch.commit();

  console.log('[bootstrap] staff user ready:', staffUid, 'staff@giftflow.example / staffpass123');
  console.log('[bootstrap] customer user ready:', customerUid, 'ava@example.com / customer123');
  console.log(`[bootstrap] seeded ${dataset.orders.length} orders, ${dataset.issues.length} issues`);
}

main().catch((error) => {
  console.error('[bootstrap] failed', error);
  process.exit(1);
});
