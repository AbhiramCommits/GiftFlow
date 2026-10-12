import { StubChatModel } from '@giftflow/agent';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../app';
import type { Order } from '../domain/schemas';
import { InMemoryRepo } from '../repos/inMemoryRepo';
import { createAgentService } from '../services/agentService';
import { fakeVerifier } from './helpers';

const SEED_ORDER: Order = {
  id: 'o_old',
  ownerUid: 'u_ava',
  recipientName: 'Jordan',
  recipientEmail: 'jordan@example.com',
  occasion: 'birthday',
  items: [{ sku: 'GFT-COFFEE', name: 'Artisan Coffee Sampler', qty: 1, priceCents: 4000 }],
  totalCents: 4000,
  status: 'shipped',
  createdAt: '2025-01-01T00:00:00.000Z',
  carrier: 'UPS',
  trackingNumber: '1Z-OLD',
};

describe('agent wiring', () => {
  it('runs triage on issue creation, persists an AgentRun, and replays it', async () => {
    const repo = new InMemoryRepo();
    await repo.createOrder(SEED_ORDER);
    const agentService = createAgentService({
      repo,
      model: new StubChatModel(),
      now: () => new Date('2025-02-10T00:00:00.000Z'),
    });
    const app = createApp({ repo, verifier: fakeVerifier, agentService });

    const res = await request(app)
      .post('/api/orders/o_old/issues')
      .set('Authorization', 'Bearer token-ava')
      .send({ text: 'My package never arrived at all.' });

    expect(res.status).toBe(201);
    expect(res.body.agentRunId).toBeTruthy();
    expect(res.body.decision).toBe('auto_refund_full');
    expect(res.body.escalated).toBe(false);

    const run = await repo.getAgentRun(res.body.agentRunId);
    expect(run).not.toBeNull();
    expect(run?.modelBackend).toBe('stub');
    expect(run?.toolCalls.length).toBeGreaterThan(0);

    const issue = await repo.getIssue(res.body.issueId);
    expect(issue?.status).toBe('auto_resolved');
    expect(issue?.agentRunId).toBe(res.body.agentRunId);

    const order = await repo.getOrder('o_old');
    expect(order?.status).toBe('refunded');

    const replay = await request(app)
      .post(`/api/ops/agent-runs/${res.body.agentRunId}/replay`)
      .set('Authorization', 'Bearer token-staff');
    expect(replay.status).toBe(200);
    expect(replay.body.decisionChanged).toBe(false);
    expect(replay.body.replayedDecision).toBe('auto_refund_full');
  });

  it('does not allow customers to replay runs', async () => {
    const repo = new InMemoryRepo();
    await repo.createOrder(SEED_ORDER);
    const agentService = createAgentService({ repo, model: new StubChatModel() });
    const app = createApp({ repo, verifier: fakeVerifier, agentService });
    const res = await request(app)
      .post('/api/ops/agent-runs/whatever/replay')
      .set('Authorization', 'Bearer token-ava');
    expect(res.status).toBe(403);
  });
});
