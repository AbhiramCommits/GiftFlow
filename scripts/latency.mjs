// Response times of a deployed GiftFlow over the network, one request at a time.
// usage: API_URL=https://... FIREBASE_API_KEY=... node scripts/latency.mjs > reports/live_run.json
const { API_URL, FIREBASE_API_KEY } = process.env;
const headers = { 'content-type': 'application/json' };
const post = (url, body) => fetch(url, { method: 'POST', headers, body: JSON.stringify(body) });

const account = await post(
  `https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${FIREBASE_API_KEY}`,
  {
    email: `latency-${Date.now()}@example.com`,
    password: crypto.randomUUID(),
    returnSecureToken: true,
  },
);
headers.authorization = `Bearer ${(await account.json()).idToken}`;

async function measure(name, n, send) {
  const times = [];
  const bodies = [];
  // The first request opens the connection and is not counted.
  for (let i = 0; i <= n; i += 1) {
    const started = performance.now();
    const reply = await send(i);
    const body = await reply.json();
    if (!reply.ok) throw new Error(`${name}: ${reply.status} ${JSON.stringify(body)}`);
    if (i > 0) times.push(performance.now() - started);
    bodies.push(body);
  }
  times.sort((a, b) => a - b);
  const at = (q) => Math.round(times[Math.ceil(n * q) - 1]);
  results.push({ name, n, p50_ms: at(0.5), p95_ms: at(0.95) });
  return bodies;
}

const results = [];
await measure('health check', 100, () => fetch(`${API_URL}/api/healthz`));
const orders = await measure('create an order', 40, () =>
  post(`${API_URL}/api/orders`, {
    recipientName: 'Test',
    recipientEmail: 'test@example.com',
    occasion: 'birthday',
    items: [{ sku: 'GFT-PLANT', qty: 1, priceCents: 1 }],
  }),
);
await measure('list orders', 100, () => fetch(`${API_URL}/api/orders`, { headers }));
await measure('report a problem, decided by the keyword stub', 30, (i) =>
  post(`${API_URL}/api/orders/${orders[i].id}/issues`, {
    text: 'I changed my mind, please cancel my order.',
  }),
);
const setup =
  'Cloud Run and Firestore in us-central1, called from one laptop through Firebase Hosting';
console.log(JSON.stringify({ measuredAt: new Date().toISOString(), setup, results }, null, 2));
