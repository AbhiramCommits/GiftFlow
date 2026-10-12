import type { BaseMessage } from '@langchain/core/messages';
import { describe, expect, it } from 'vitest';
import { runTriage } from '../graph/triage';
import { StubChatModel } from '../models';
import type { TriageChatModel } from '../models';
import type { Ticket } from '../types';
import { FIXED_NOW, makeHarness, makeOrder } from './helpers';

function ticket(text: string): Ticket {
  return { id: 't_1', orderId: 'o_1', ownerUid: 'u_1', text };
}

function daysAgo(days: number): string {
  return new Date(FIXED_NOW.getTime() - days * 86_400_000).toISOString();
}

describe('triage graph decisions', () => {
  it('auto-refunds in full for a clear never-arrived parcel at least 7 days late', async () => {
    const { deps, refunds } = makeHarness(
      makeOrder({ status: 'shipped', totalCents: 5000 }),
      { daysLate: 10 },
    );
    const run = await runTriage(ticket('My order never arrived at all.'), deps);
    expect(run.decision).toBe('auto_refund_full');
    expect(run.escalated).toBe(false);
    expect(refunds).toEqual([{ orderId: 'o_1', amountCents: 5000 }]);
    expect(run.steps.map((s) => s.node)).toEqual(['classify', 'gather', 'decide', 'act']);
  });

  it('escalates when a refund exceeds the auto-approve cap', async () => {
    const { deps } = makeHarness(
      makeOrder({ status: 'shipped', totalCents: 20_000 }),
      { daysLate: 10 },
    );
    const run = await runTriage(ticket('My order never arrived.'), deps);
    expect(run.decision).toBe('escalate_to_human');
    expect(run.escalated).toBe(true);
    expect(run.rationale).toContain('cap');
  });

  it('escalates when model confidence is below the threshold', async () => {
    const { deps } = makeHarness(makeOrder({ status: 'shipped' }), { daysLate: 2 });
    const run = await runTriage(
      ticket('It is sort of late and also maybe damaged and I want to cancel.'),
      deps,
    );
    expect(run.escalated).toBe(true);
    expect(run.decision).toBe('escalate_to_human');
  });

  it('auto-refunds partially for damage within 30 days', async () => {
    const { deps, refunds } = makeHarness(
      makeOrder({ status: 'delivered', deliveredAt: daysAgo(5), totalCents: 6000 }),
    );
    const run = await runTriage(ticket('The item arrived broken and cracked.'), deps);
    expect(run.decision).toBe('auto_refund_partial');
    expect(refunds).toEqual([{ orderId: 'o_1', amountCents: 3000 }]);
  });

  it('escalates damage reported after the 30-day window', async () => {
    const { deps } = makeHarness(
      makeOrder({ status: 'delivered', deliveredAt: daysAgo(45), totalCents: 6000 }),
    );
    const run = await runTriage(ticket('The item arrived broken, I want a refund.'), deps);
    expect(run.escalated).toBe(true);
    expect(run.decision).toBe('escalate_to_human');
    expect(run.policyRuleIds).toContain('POLICY-DMG-30-EXPIRED');
  });

  it('reships for a wrong item', async () => {
    const { deps, reships } = makeHarness(makeOrder({ status: 'delivered', deliveredAt: daysAgo(3) }));
    const run = await runTriage(ticket('I received the wrong item and it is not what I ordered.'), deps);
    expect(run.decision).toBe('reship');
    expect(reships).toEqual(['o_1']);
  });

  it('sends a tracking update for a late delivery', async () => {
    const { deps, notifications } = makeHarness(
      makeOrder({ status: 'shipped' }),
      { daysLate: 2 },
    );
    const run = await runTriage(ticket('The tracking has not moved and my order is late.'), deps);
    expect(run.decision).toBe('send_tracking_update');
    expect(run.escalated).toBe(false);
    expect(notifications.length).toBeGreaterThan(0);
  });

  it('cancels an order that has not shipped', async () => {
    const { deps, cancellations } = makeHarness(makeOrder({ status: 'paid' }));
    const run = await runTriage(ticket('Please cancel my order, I changed my mind.'), deps);
    expect(run.decision).toBe('cancel_order');
    expect(cancellations).toEqual(['o_1']);
  });

  it('escalates a cancellation after shipping', async () => {
    const { deps } = makeHarness(makeOrder({ status: 'shipped' }));
    const run = await runTriage(ticket('Please cancel my order.'), deps);
    expect(run.escalated).toBe(true);
  });

  it('escalates billing questions', async () => {
    const { deps } = makeHarness(makeOrder());
    const run = await runTriage(ticket('I was double charged, please check my invoice.'), deps);
    expect(run.decision).toBe('escalate_to_human');
  });

  it('records tool calls with args and durations', async () => {
    const { deps } = makeHarness(makeOrder({ status: 'shipped', totalCents: 4000 }), { daysLate: 9 });
    const run = await runTriage(ticket('The package never arrived.'), deps);
    const names = run.toolCalls.map((call) => call.name);
    expect(names).toContain('lookupOrder');
    expect(names).toContain('getShipmentStatus');
    expect(names).toContain('checkRefundEligibility');
    for (const call of run.toolCalls) {
      expect(call.durationMs).toBeGreaterThanOrEqual(0);
    }
  });
});

class FlakyModel implements TriageChatModel {
  readonly backend = 'stub' as const;
  calls = 0;
  async invoke(messages: BaseMessage[]): Promise<BaseMessage> {
    this.calls += 1;
    if (this.calls === 1) throw new Error('transient model failure');
    const inner = new StubChatModel();
    return inner.invoke(messages);
  }
}

class DeadModel implements TriageChatModel {
  readonly backend = 'stub' as const;
  calls = 0;
  async invoke(): Promise<BaseMessage> {
    this.calls += 1;
    throw new Error('model permanently down');
  }
}

class HangingModel implements TriageChatModel {
  readonly backend = 'stub' as const;
  async invoke(_messages: BaseMessage[], options?: { signal?: AbortSignal }): Promise<BaseMessage> {
    return new Promise((_resolve, reject) => {
      options?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
    });
  }
}

describe('triage resilience', () => {
  it('retries a transient model failure and succeeds', async () => {
    const model = new FlakyModel();
    const { deps } = makeHarness(makeOrder({ status: 'shipped', totalCents: 4000 }), {
      daysLate: 9,
      model,
    });
    const run = await runTriage(ticket('My package never arrived.'), deps);
    expect(model.calls).toBe(2);
    expect(run.classification).toBe('never_arrived');
    expect(run.decision).toBe('auto_refund_full');
  });

  it('escalates instead of crashing when the model is permanently down', async () => {
    const model = new DeadModel();
    const harness = makeHarness(makeOrder(), { model });
    harness.deps.modelRetry = { attempts: 3, timeoutMs: 200, backoffMs: 1 };
    const run = await runTriage(ticket('Something is wrong.'), harness.deps);
    expect(model.calls).toBe(3);
    expect(run.escalated).toBe(true);
    expect(run.decision).toBe('escalate_to_human');
    expect(run.confidence).toBe(0);
  });

  it('times out a hung model call and escalates', async () => {
    const model = new HangingModel();
    const harness = makeHarness(makeOrder(), { model });
    harness.deps.modelRetry = { attempts: 1, timeoutMs: 50, backoffMs: 1 };
    const run = await runTriage(ticket('Anything.'), harness.deps);
    expect(run.escalated).toBe(true);
    expect(run.notes.some((note) => note.toLowerCase().includes('failed'))).toBe(true);
  });
});
