/**
 * End-to-end check of a running GiftFlow, local or live. It makes one throwaway customer.
 *
 *   npm run smoke                                      # emulators and API on this machine
 *   API_URL=https://... FIREBASE_API_KEY=... FIREBASE_PROJECT_ID=... npm run smoke
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const LIVE = Boolean(process.env.FIREBASE_API_KEY);
const API = process.env.API_URL ?? 'http://localhost:8080';
const PROJECT = process.env.FIREBASE_PROJECT_ID ?? 'giftflow-local';
const AUTH = LIVE
  ? 'https://identitytoolkit.googleapis.com/v1'
  : 'http://localhost:9099/identitytoolkit.googleapis.com/v1';
const FIRESTORE = `${LIVE ? 'https://firestore.googleapis.com' : 'http://localhost:8088'}/v1/projects/${PROJECT}/databases/(default)/documents`;

async function call(
  url: string,
  options: { method?: string; token?: string; body?: unknown } = {},
) {
  const res = await fetch(url, {
    method: options.method ?? (options.body ? 'POST' : 'GET'),
    headers: {
      'content-type': 'application/json',
      ...(options.token ? { authorization: `Bearer ${options.token}` } : {}),
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const text = await res.text();
  let json: Record<string, unknown> = {};
  try {
    json = JSON.parse(text) as Record<string, unknown>;
  } catch {
    // An HTML page here usually means that the hosting rewrite is missing.
  }
  return { status: res.status, json, text };
}

async function signUp(): Promise<string> {
  const res = await call(`${AUTH}/accounts:signUp?key=${process.env.FIREBASE_API_KEY ?? 'local'}`, {
    body: {
      email: `smoke-${randomUUID()}@example.com`,
      password: randomUUID(),
      returnSecureToken: true,
    },
  });
  assert.equal(res.status, 200, `sign-up: ${res.text}`);
  return String(res.json.idToken);
}

async function step(name: string, check: () => Promise<void>): Promise<void> {
  const started = Date.now();
  await check();
  console.log(`ok  ${name} (${Date.now() - started} ms)`);
}

async function main(): Promise<void> {
  let token = '';
  let orderId = '';
  await step('the API is up', async () => {
    // The website answers 200 with its home page for unknown addresses, so check the content.
    assert.equal((await call(`${API}/api/healthz`)).json.status, 'ok');
  });
  await step('requests without a login are refused', async () => {
    assert.equal((await call(`${API}/api/orders`)).status, 401);
  });
  await step('a customer signs up and sends a gift at the catalog price', async () => {
    token = await signUp();
    const res = await call(`${API}/api/orders`, {
      token,
      body: {
        recipientName: 'Smoke Test',
        recipientEmail: 'smoke@example.com',
        occasion: 'birthday',
        items: [{ sku: 'GFT-PLANT', qty: 2, priceCents: 1 }],
      },
    });
    assert.equal(res.status, 201, res.text);
    assert.equal(res.json.totalCents, 3998);
    orderId = String(res.json.id);
  });
  await step('the customer sees the order in the list', async () => {
    const res = await call(`${API}/api/orders`, { token });
    assert.equal(res.status, 200, res.text); // needs the Firestore index
    assert.ok(res.text.includes(orderId));
  });
  await step('the agent cancels the unshipped order', async () => {
    const res = await call(`${API}/api/orders/${orderId}/issues`, {
      token,
      body: { text: 'I changed my mind, please cancel my order.' },
    });
    assert.equal(res.status, 201, res.text);
    assert.equal(res.json.decision, 'cancel_order');
    const order = await call(`${API}/api/orders/${orderId}`, { token });
    assert.equal(order.json.status, 'cancelled');
  });
  await step('a second claim on the same order goes to a person', async () => {
    const res = await call(`${API}/api/orders/${orderId}/issues`, {
      token,
      body: { text: 'My package never arrived.' },
    });
    assert.equal(res.json.decision, 'escalate_to_human', res.text);
  });
  await step('another customer cannot see the order', async () => {
    const other = await signUp();
    assert.equal((await call(`${API}/api/orders/${orderId}`, { token: other })).status, 404);
  });
  await step('a customer cannot open the staff console', async () => {
    assert.equal((await call(`${API}/api/ops/issues`, { token })).status, 403);
  });
  await step('a customer can read but not edit the order in Firestore', async () => {
    const url = `${FIRESTORE}/orders/${orderId}`;
    assert.equal((await call(url, { token })).status, 200);
    const edit = await call(`${url}?updateMask.fieldPaths=status`, {
      method: 'PATCH',
      token,
      body: { fields: { status: { stringValue: 'shipped' } } },
    });
    assert.equal(edit.status, 403, edit.text);
  });
  console.log('Smoke test passed.');
}

main().catch((error: Error) => {
  console.error(`FAILED: ${error.message}`);
  process.exit(1);
});
