import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

function resolveRulesPath(): string {
  const candidates = [
    resolve(process.cwd(), 'firestore.rules'),
    resolve(process.cwd(), '../../firestore.rules'),
    resolve(process.cwd(), '../../../firestore.rules'),
  ];
  const found = candidates.find((candidate) => existsSync(candidate));
  if (!found) throw new Error(`firestore.rules not found from ${process.cwd()}`);
  return found;
}

const RULES_PATH = resolveRulesPath();

let testEnv: RulesTestEnvironment;

beforeAll(async () => {
  const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST ?? 'localhost:8080').split(':');
  testEnv = await initializeTestEnvironment({
    projectId: process.env.FIREBASE_PROJECT_ID ?? 'giftflow-local',
    firestore: {
      rules: readFileSync(RULES_PATH, 'utf8'),
      host: host ?? 'localhost',
      port: Number(port ?? 8080),
    },
  });
});

afterAll(async () => {
  await testEnv.cleanup();
});

beforeEach(async () => {
  await testEnv.clearFirestore();
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await setDoc(doc(db, 'orders/o_alice'), { ownerUid: 'alice', status: 'shipped' });
    await setDoc(doc(db, 'orders/o_bob'), { ownerUid: 'bob', status: 'shipped' });
    await setDoc(doc(db, 'issues/i_alice'), { ownerUid: 'alice', orderId: 'o_alice', status: 'open' });
    await setDoc(doc(db, 'agentRuns/r_1'), { ticketId: 'i_alice', orderId: 'o_alice' });
  });
});

describe('firestore security rules', () => {
  it('denies unauthenticated reads', async () => {
    const db = testEnv.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(db, 'orders/o_alice')));
  });

  it('lets a customer read their own order but not another customer order', async () => {
    const db = testEnv.authenticatedContext('alice', { role: 'customer' }).firestore();
    await assertSucceeds(getDoc(doc(db, 'orders/o_alice')));
    await assertFails(getDoc(doc(db, 'orders/o_bob')));
  });

  it('lets staff read any order', async () => {
    const db = testEnv.authenticatedContext('sam', { role: 'staff' }).firestore();
    await assertSucceeds(getDoc(doc(db, 'orders/o_bob')));
  });

  it('denies non-staff access to agentRuns', async () => {
    const db = testEnv.authenticatedContext('alice', { role: 'customer' }).firestore();
    await assertFails(getDoc(doc(db, 'agentRuns/r_1')));
  });

  it('lets staff read agentRuns', async () => {
    const db = testEnv.authenticatedContext('sam', { role: 'staff' }).firestore();
    await assertSucceeds(getDoc(doc(db, 'agentRuns/r_1')));
  });

  it('lets a customer read their own issue but not another customer issue', async () => {
    const alice = testEnv.authenticatedContext('alice', { role: 'customer' }).firestore();
    await assertSucceeds(getDoc(doc(alice, 'issues/i_alice')));
    await assertFails(getDoc(doc(alice, 'issues/i_bob_missing')));
  });

  it('stops customers from editing the facts the refund policy uses', async () => {
    const db = testEnv.authenticatedContext('alice', { role: 'customer' }).firestore();
    await assertFails(updateDoc(doc(db, 'orders/o_alice'), { createdAt: '2020-01-01' }));
    await assertFails(updateDoc(doc(db, 'orders/o_alice'), { totalCents: 7500 }));
    await assertFails(setDoc(doc(db, 'orders/o_new'), { ownerUid: 'alice', status: 'shipped' }));
    await assertFails(setDoc(doc(db, 'issues/i_new'), { ownerUid: 'alice', status: 'open' }));
  });
});
