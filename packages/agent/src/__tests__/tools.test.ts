import { describe, expect, it } from 'vitest';
import { createTriageTools } from '../tools/tools';
import type { Eligibility, NotificationResult, OrderView, ShipmentStatus, ToolCallRecord } from '../types';
import { makeHarness, makeOrder } from './helpers';

function recorder(): { calls: ToolCallRecord[]; sink: { record: (c: ToolCallRecord) => void } } {
  const calls: ToolCallRecord[] = [];
  return { calls, sink: { record: (call) => calls.push(call) } };
}

describe('triage tools', () => {
  it('lookupOrder returns the snapshot and records args/duration', async () => {
    const { sink, calls } = recorder();
    const { deps } = makeHarness(makeOrder({ id: 'o_9', status: 'paid' }));
    const tools = createTriageTools(deps, sink);

    const order = (await tools.lookupOrder.invoke({ orderId: 'o_9' })) as OrderView;

    expect(order.id).toBe('o_9');
    expect(order.status).toBe('paid');
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ name: 'lookupOrder', args: { orderId: 'o_9' } });
    expect(calls[0]!.durationMs).toBeGreaterThanOrEqual(0);
  });

  it('getShipmentStatus returns carrier, tracking and daysLate', async () => {
    const { sink } = recorder();
    const { deps } = makeHarness(makeOrder({ id: 'o_1', carrier: 'DHL' }), { daysLate: 4 });
    const tools = createTriageTools(deps, sink);

    const status = (await tools.getShipmentStatus.invoke({ orderId: 'o_1' })) as ShipmentStatus;

    expect(status.carrier).toBe('DHL');
    expect(status.trackingNumber).toBe('1Z-TRACK');
    expect(status.daysLate).toBe(4);
  });

  it('checkRefundEligibility delegates to the deterministic policy', async () => {
    const { sink } = recorder();
    const { deps } = makeHarness(makeOrder({ status: 'shipped', totalCents: 5000 }), { daysLate: 9 });
    const tools = createTriageTools(deps, sink);

    const result = (await tools.checkRefundEligibility.invoke({
      orderId: 'o_1',
      reason: 'never_arrived',
    })) as Eligibility;

    expect(result.eligible).toBe(true);
    expect(result.maxRefundCents).toBe(5000);
    expect(result.policyRule).toBe('POLICY-FULL-NA-7');
  });

  it('notifyCustomer writes through the injected notification sink', async () => {
    const { sink } = recorder();
    const harness = makeHarness(makeOrder({ id: 'o_1' }));
    const tools = createTriageTools(harness.deps, sink);

    const result = (await tools.notifyCustomer.invoke({
      orderId: 'o_1',
      template: 'tracking_update',
      vars: { foo: 'bar' },
    })) as NotificationResult;

    expect(result.queued).toBe(true);
    expect(harness.notifications).toHaveLength(1);
    expect(harness.notifications[0]).toMatchObject({ template: 'tracking_update' });
  });
});
