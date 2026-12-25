import request from 'supertest';
import { describe, expect, it } from 'vitest';
import type { AgentRun } from '../domain/schemas';
import { buildTestApp } from './helpers';

const AVA = 'Bearer token-ava';
const BEN = 'Bearer token-ben';
const STAFF = 'Bearer token-staff';

const orderBody = {
  recipientName: 'Jordan',
  recipientEmail: 'jordan@example.com',
  occasion: 'birthday',
  items: [{ sku: 'GFT-COFFEE', name: 'Artisan Coffee Sampler', qty: 2, priceCents: 3499 }],
};

describe('health', () => {
  it.each(['/healthz', '/api/healthz'])('GET %s returns ok', async (path) => {
    const { app } = buildTestApp();
    const res = await request(app).get(path);
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(typeof res.body.uptimeSec).toBe('number');
  });

  it('unknown route returns 404 envelope', async () => {
    const { app } = buildTestApp();
    const res = await request(app).get('/nope');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('not_found');
  });
});

describe('auth', () => {
  it('rejects requests without a token', async () => {
    const { app } = buildTestApp();
    const res = await request(app).get('/api/orders');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('unauthorized');
  });

  it('rejects requests with an invalid token', async () => {
    const { app } = buildTestApp();
    const res = await request(app).get('/api/orders').set('Authorization', 'Bearer nope');
    expect(res.status).toBe(401);
  });

  it('forbids customers from ops routes', async () => {
    const { app } = buildTestApp();
    const res = await request(app).get('/api/ops/issues').set('Authorization', AVA);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('forbidden');
  });
});

describe('orders', () => {
  it('creates an order and computes the server-side total', async () => {
    const { app } = buildTestApp();
    const res = await request(app).post('/api/orders').set('Authorization', AVA).send(orderBody);
    expect(res.status).toBe(201);
    expect(res.body.totalCents).toBe(6998);
    expect(res.body.ownerUid).toBe('u_ava');
    expect(res.body.status).toBe('created');
  });

  it('rejects an invalid body with a 400 zod envelope', async () => {
    const { app } = buildTestApp();
    const res = await request(app)
      .post('/api/orders')
      .set('Authorization', AVA)
      .send({ recipientName: '', items: [] });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('validation_error');
    expect(res.body.error.details).toBeTruthy();
  });

  it('lists only the caller orders (per-user scoping)', async () => {
    const { app } = buildTestApp();
    await request(app).post('/api/orders').set('Authorization', AVA).send(orderBody);
    await request(app).post('/api/orders').set('Authorization', BEN).send(orderBody);
    const res = await request(app).get('/api/orders').set('Authorization', AVA);
    expect(res.status).toBe(200);
    expect(res.body.items).toHaveLength(1);
    expect(res.body.items[0].ownerUid).toBe('u_ava');
  });

  it('hides other users orders behind a 404', async () => {
    const { app } = buildTestApp();
    const created = await request(app)
      .post('/api/orders')
      .set('Authorization', AVA)
      .send(orderBody);
    const res = await request(app).get(`/api/orders/${created.body.id}`).set('Authorization', BEN);
    expect(res.status).toBe(404);
  });

  it('lets staff read any order', async () => {
    const { app } = buildTestApp();
    const created = await request(app)
      .post('/api/orders')
      .set('Authorization', AVA)
      .send(orderBody);
    const res = await request(app)
      .get(`/api/orders/${created.body.id}`)
      .set('Authorization', STAFF);
    expect(res.status).toBe(200);
    expect(res.body.id).toBe(created.body.id);
  });

  it('returns 404 for a missing order', async () => {
    const { app } = buildTestApp();
    const res = await request(app).get('/api/orders/does-not-exist').set('Authorization', AVA);
    expect(res.status).toBe(404);
  });
});

describe('issues', () => {
  it('opens an issue ticket on an owned order', async () => {
    const { app } = buildTestApp();
    const created = await request(app)
      .post('/api/orders')
      .set('Authorization', AVA)
      .send(orderBody);
    const res = await request(app)
      .post(`/api/orders/${created.body.id}/issues`)
      .set('Authorization', AVA)
      .send({ text: 'My gift never arrived and tracking is stuck.' });
    expect(res.status).toBe(201);
    expect(res.body.status).toBe('open');

    const order = await request(app)
      .get(`/api/orders/${created.body.id}`)
      .set('Authorization', AVA);
    expect(order.body.status).toBe('issue_open');
  });

  it('cannot open an issue on someone else order', async () => {
    const { app } = buildTestApp();
    const created = await request(app)
      .post('/api/orders')
      .set('Authorization', AVA)
      .send(orderBody);
    const res = await request(app)
      .post(`/api/orders/${created.body.id}/issues`)
      .set('Authorization', BEN)
      .send({ text: 'Trying to tamper with another order.' });
    expect(res.status).toBe(404);
  });
});

describe('ops', () => {
  it('lists issues for staff', async () => {
    const { app } = buildTestApp();
    const created = await request(app)
      .post('/api/orders')
      .set('Authorization', AVA)
      .send(orderBody);
    await request(app)
      .post(`/api/orders/${created.body.id}/issues`)
      .set('Authorization', AVA)
      .send({ text: 'Where is my package?' });
    const res = await request(app).get('/api/ops/issues').set('Authorization', STAFF);
    expect(res.status).toBe(200);
    expect(res.body.items).toHaveLength(1);
  });

  it('returns 404 for a missing agent run', async () => {
    const { app } = buildTestApp();
    const res = await request(app).get('/api/ops/agent-runs/missing').set('Authorization', STAFF);
    expect(res.status).toBe(404);
  });

  it('forbids customers from overriding decisions', async () => {
    const { app } = buildTestApp();
    const res = await request(app)
      .post('/api/ops/agent-runs/anything/override')
      .set('Authorization', AVA)
      .send({ decision: 'auto_refund_full', note: 'nope' });
    expect(res.status).toBe(403);
  });

  it('records an override and updates issue + order', async () => {
    const { app, repo } = buildTestApp();
    const created = await request(app)
      .post('/api/orders')
      .set('Authorization', AVA)
      .send(orderBody);
    const issue = await request(app)
      .post(`/api/orders/${created.body.id}/issues`)
      .set('Authorization', AVA)
      .send({ text: 'The item arrived damaged.' });

    const run: AgentRun = {
      id: 'run_1',
      ticketId: issue.body.id,
      orderId: created.body.id,
      startedAt: '2025-01-01T00:00:00.000Z',
      finishedAt: '2025-01-01T00:00:01.000Z',
      steps: [],
      decision: 'escalate_to_human',
      confidence: 0.5,
      escalated: true,
      toolCalls: [],
      modelBackend: 'stub',
      policyRuleIds: [],
    };
    await repo.createAgentRun(run);

    const res = await request(app)
      .post('/api/ops/agent-runs/run_1/override')
      .set('Authorization', STAFF)
      .send({ decision: 'auto_refund_full', note: 'Approved by ops' });
    expect(res.status).toBe(200);
    expect(res.body.run.overrideDecision).toBe('auto_refund_full');
    expect(res.body.issue.status).toBe('overridden');
    expect(res.body.order.status).toBe('refunded');
  });

  it('exposes metrics to staff', async () => {
    const { app } = buildTestApp();
    const res = await request(app).get('/api/ops/metrics').set('Authorization', STAFF);
    expect(res.status).toBe(200);
    expect(res.body.issueCounts).toMatchObject({
      open: expect.any(Number),
      auto_resolved: expect.any(Number),
      escalated: expect.any(Number),
      overridden: expect.any(Number),
    });
    expect(typeof res.body.autoResolutionRate).toBe('number');
    expect(res.body.latencyMs).toMatchObject({ p50: expect.any(Number), p95: expect.any(Number) });
  });
});
