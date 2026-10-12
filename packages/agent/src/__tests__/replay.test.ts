import { describe, expect, it } from 'vitest';
import { replayRun } from '../graph/replay';
import { runTriage } from '../graph/triage';
import type { Ticket } from '../types';
import { makeHarness, makeOrder } from './helpers';

function ticket(text: string): Ticket {
  return { id: 't_1', orderId: 'o_1', ownerUid: 'u_1', text };
}

describe('replay', () => {
  it('replays a stored run deterministically with no decision change', async () => {
    const { deps } = makeHarness(makeOrder({ status: 'shipped', totalCents: 4000 }), { daysLate: 9 });
    const run = await runTriage(ticket('My order never arrived.'), deps);

    const first = replayRun(run);
    const second = replayRun(run);

    expect(first.decisionChanged).toBe(false);
    expect(first.replayedDecision).toBe(run.decision);
    expect(first.classification).toBe(run.classification);
    expect(second).toStrictEqual(first);
    expect(first.classification).toBe('never_arrived');
  });

  it('does not need the model or network to replay', async () => {
    const { deps } = makeHarness(makeOrder({ status: 'delivered', deliveredAt: '2025-01-28T00:00:00.000Z' }));
    const run = await runTriage(ticket('The item arrived damaged and broken.'), deps);
    const result = replayRun({
      id: run.id,
      decision: run.decision,
      confidence: run.confidence,
      classification: run.classification,
      toolCalls: run.toolCalls,
    });
    expect(result.replayedDecision).toBe('auto_refund_partial');
    expect(result.decisionChanged).toBe(false);
  });

  it('reports a diff when the policy changes the outcome', async () => {
    const { deps } = makeHarness(makeOrder({ status: 'shipped', totalCents: 4000 }), { daysLate: 9 });
    const run = await runTriage(ticket('My order never arrived.'), deps);

    const result = replayRun({
      id: run.id,
      decision: run.decision,
      confidence: run.confidence,
      classification: run.classification,
      toolCalls: run.toolCalls,
      policy: { confidenceThreshold: 0.65, autoApproveCents: 0 },
    });

    expect(result.decisionChanged).toBe(true);
    expect(result.originalDecision).toBe('auto_refund_full');
    expect(result.replayedDecision).toBe('escalate_to_human');
  });
});
