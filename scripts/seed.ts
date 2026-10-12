import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { buildSeedDataset } from './lib/seedData';

async function writeToEmulator(): Promise<void> {
  const { getFirestoreDb } = await import('../packages/api/src/db/firebase');
  const { COLLECTIONS } = await import('../packages/api/src/domain/collections');
  const db = getFirestoreDb();
  const dataset = buildSeedDataset();

  const batch = db.batch();
  for (const user of dataset.users) {
    batch.set(db.collection(COLLECTIONS.users).doc(user.uid), user);
  }
  for (const order of dataset.orders) {
    batch.set(db.collection(COLLECTIONS.orders).doc(order.id), order);
  }
  for (const issue of dataset.issues) {
    batch.set(db.collection(COLLECTIONS.issues).doc(issue.id), issue);
  }
  for (const run of dataset.agentRuns) {
    batch.set(db.collection(COLLECTIONS.agentRuns).doc(run.id), run);
  }
  await batch.commit();
  console.log(
    `[seed] wrote ${dataset.users.length} users, ${dataset.orders.length} orders, ` +
      `${dataset.issues.length} issues, ${dataset.agentRuns.length} agentRuns to Firestore emulator`,
  );
}

function writeToFile(): void {
  const dataset = buildSeedDataset();
  const out = resolve(__dirname, '../data/seed.json');
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, `${JSON.stringify(dataset, null, 2)}\n`, 'utf8');
  console.log(
    `[seed] wrote ${dataset.users.length} users, ${dataset.orders.length} orders, ` +
      `${dataset.issues.length} issues, ${dataset.agentRuns.length} agentRuns to ${out}`,
  );
}

async function main(): Promise<void> {
  if (process.env.FIRESTORE_EMULATOR_HOST) {
    await writeToEmulator();
  } else {
    writeToFile();
  }
}

main().catch((err) => {
  console.error('[seed] failed', err);
  process.exit(1);
});
