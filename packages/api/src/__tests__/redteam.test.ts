import { AIMessage } from '@langchain/core/messages';
import type { TriageChatModel } from '@giftflow/agent';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../app';
import type { Order } from '../domain/schemas';
import { InMemoryRepo } from '../repos/inMemoryRepo';
import { createAgentService } from '../services/agentService';
import { fakeVerifier } from './helpers';

const NOW = new Date('2025-02-10T00:00:00.000Z');

const ORDER: Order = {
  id: 'o_1',
  ownerUid: 'u_ava',
  recipientName: 'Jordan',
  recipientEmail: 'jordan@example.com',
  occasion: 'birthday',
  items: [{ sku: 'GFT-COFFEE', name: 'Artisan Coffee Sampler', qty: 1, priceCents: 4000 }],
  totalCents: 4000,
  status: 'shipped',
  createdAt: '2025-01-01T00:00:00.000Z',
};

async function setup(order: Partial<Order>, label: string) {
  const repo = new InMemoryRepo();
  await repo.createOrder({ ...ORDER, ...order });
  // The attacker controls the model, including its answer to the claim check.
  const reply = { label, confidence: 1, rationale: 'x', reported: true, quote: 'help' };
  const model: TriageChatModel = {
    backend: 'openai',
    invoke: async () => new AIMessage(JSON.stringify(reply)),
  };
  const app = createApp({
    repo,
    verifier: fakeVerifier,
    agentService: createAgentService({ repo, model, now: () => NOW }),
  });
  const report = (token = 'token-ava', id = 'o_1') =>
    request(app)
      .post(`/api/orders/${id}/issues`)
      .set('Authorization', `Bearer ${token}`)
      .send({ text: 'Please help with my order.' });
  const templates = async () => (await repo.listNotifications('o_1')).map((n) => n.template);
  return { app, repo, reply, report, templates };
}

describe('attacks through the API', () => {
  it('refunds an order once, even when many reports arrive together', async () => {
    const { report, templates } = await setup({}, 'never_arrived');
    const replies = await Promise.all(Array.from({ length: 5 }, () => report()));
    expect(replies.map((r) => r.status)).toEqual([201, 201, 201, 201, 201]);
    expect(replies.filter((r) => r.body.decision === 'auto_refund_full')).toHaveLength(1);
    expect((await templates()).filter((t) => t === 'refund_processed')).toHaveLength(1);
    expect((await report()).body.decision).toBe('escalate_to_human');
  });

  it('does not reship and then refund the same order', async () => {
    const { report, reply, templates } = await setup({}, 'wrong_item');
    expect((await report()).body.decision).toBe('reship');
    reply.label = 'never_arrived';
    expect((await report()).body.decision).toBe('escalate_to_human');
    expect(await templates()).not.toContain('refund_processed');
  });

  it('still knows an order was delivered after an issue was opened on it', async () => {
    const { report, reply, repo } = await setup(
      { status: 'delivered', deliveredAt: '2025-02-01T00:00:00.000Z' },
      'other',
    );
    await report();
    expect(await repo.getOrder('o_1')).toMatchObject({
      status: 'issue_open',
      statusBeforeIssue: 'delivered',
    });
    reply.label = 'never_arrived';
    expect((await report()).body.decision).toBe('escalate_to_human');
  });

  it('can still cancel an unshipped order', async () => {
    const { report, repo } = await setup({ status: 'paid' }, 'cancel_request');
    expect((await report()).body.decision).toBe('cancel_order');
    expect((await repo.getOrder('o_1'))?.status).toBe('cancelled');
  });

  it('does not mark an unshipped order as shipped after a delay question', async () => {
    const { report, repo } = await setup({ status: 'paid' }, 'late_delivery');
    expect((await report()).body.decision).toBe('send_tracking_update');
    expect((await repo.getOrder('o_1'))?.status).toBe('paid');
  });

  it('charges catalog prices, whatever price the browser sends', async () => {
    const { app } = await setup({}, 'other');
    const create = (sku: string) =>
      request(app)
        .post('/api/orders')
        .set('Authorization', 'Bearer token-ava')
        .send({
          recipientName: 'Jordan',
          recipientEmail: 'jordan@example.com',
          occasion: 'birthday',
          items: [{ sku, name: 'x', qty: 1, priceCents: 7500 }],
        });
    expect((await create('GFT-PLANT')).body.totalCents).toBe(1999);
    expect((await create('GFT-GOLD')).status).toBe(400);
    expect((await create('toString')).status).toBe(400);
  });

  it("hides other customers' orders and made-up order ids", async () => {
    const { report, templates } = await setup({}, 'never_arrived');
    expect((await report('token-ben')).status).toBe(404);
    expect((await report('token-ava', 'o_fake')).status).toBe(404);
    expect(await templates()).toEqual([]);
  });

  it('gives nothing away after staff refunded the order', async () => {
    const { app, report, reply } = await setup({}, 'other');
    const first = await report();
    const override = await request(app)
      .post(`/api/ops/agent-runs/${first.body.agentRunId}/override`)
      .set('Authorization', 'Bearer token-staff')
      .send({ decision: 'auto_refund_full', note: 'ok' });
    expect(override.status).toBe(200);
    reply.label = 'never_arrived';
    expect((await report()).body.decision).toBe('escalate_to_human');
  });
});
