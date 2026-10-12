import { describe, expect, it } from 'vitest';
import { checkRefundEligibility } from '../tools/policy';
import { FIXED_NOW, makeOrder } from './helpers';

function daysAgo(days: number): string {
  return new Date(FIXED_NOW.getTime() - days * 86_400_000).toISOString();
}

describe('refund policy engine', () => {
  it('full refund only once never-arrived is at least 7 days late (6 vs 7 boundary)', () => {
    const six = checkRefundEligibility(
      makeOrder({ status: 'shipped', daysLate: 6 }),
      'never_arrived',
      FIXED_NOW,
    );
    expect(six.eligible).toBe(false);
    expect(six.policyRule).toBe('POLICY-NA-WAIT-7');

    const seven = checkRefundEligibility(
      makeOrder({ status: 'shipped', daysLate: 7, totalCents: 4200 }),
      'never_arrived',
      FIXED_NOW,
    );
    expect(seven.eligible).toBe(true);
    expect(seven.maxRefundCents).toBe(4200);
    expect(seven.policyRule).toBe('POLICY-FULL-NA-7');
  });

  it('partial damage refund within 30 days (29 vs 31 boundary)', () => {
    const within = checkRefundEligibility(
      makeOrder({ status: 'delivered', deliveredAt: daysAgo(29), totalCents: 5000 }),
      'damaged_item',
      FIXED_NOW,
    );
    expect(within.eligible).toBe(true);
    expect(within.maxRefundCents).toBe(2500);
    expect(within.policyRule).toBe('POLICY-PART-DMG-30');

    const outside = checkRefundEligibility(
      makeOrder({ status: 'delivered', deliveredAt: daysAgo(31), totalCents: 5000 }),
      'damaged_item',
      FIXED_NOW,
    );
    expect(outside.eligible).toBe(false);
    expect(outside.policyRule).toBe('POLICY-DMG-30-EXPIRED');
  });

  it('hard cut-off after 60 days since delivery (59 vs 61 boundary)', () => {
    const fiftyNine = checkRefundEligibility(
      makeOrder({ status: 'delivered', deliveredAt: daysAgo(59), totalCents: 5000 }),
      'damaged_item',
      FIXED_NOW,
    );
    expect(fiftyNine.policyRule).not.toBe('POLICY-DELIVERED-60');

    const sixtyOne = checkRefundEligibility(
      makeOrder({ status: 'delivered', deliveredAt: daysAgo(61), totalCents: 5000 }),
      'never_arrived',
      FIXED_NOW,
    );
    expect(sixtyOne.eligible).toBe(false);
    expect(sixtyOne.policyRule).toBe('POLICY-DELIVERED-60');
  });

  it('wrong item is reship-eligible with no cash refund', () => {
    const result = checkRefundEligibility(makeOrder({ status: 'delivered' }), 'wrong_item', FIXED_NOW);
    expect(result.eligible).toBe(true);
    expect(result.maxRefundCents).toBe(0);
    expect(result.policyRule).toBe('POLICY-RESHIP-WRONG');
  });

  it('cancellation allowed only before the order ships', () => {
    const before = checkRefundEligibility(makeOrder({ status: 'paid' }), 'cancel_request', FIXED_NOW);
    expect(before.eligible).toBe(true);
    expect(before.policyRule).toBe('POLICY-CANCEL-BEFORE-SHIP');

    const after = checkRefundEligibility(
      makeOrder({ status: 'shipped' }),
      'cancel_request',
      FIXED_NOW,
    );
    expect(after.eligible).toBe(false);
    expect(after.policyRule).toBe('POLICY-CANCEL-AFTER-SHIP');
  });
});
