import type { Eligibility, OrderView, RefundReason } from '../types';
import { daysBetween } from '../utils/time';

/**
 * Deterministic refund/returns policy. Every branch returns a stable rule id so
 * that decisions can be explained and audited.
 *
 * Rules:
 *  - POLICY-FULL-NA-7        full refund when the parcel never arrived and is >= 7 days late
 *  - POLICY-NA-WAIT-7        not yet eligible: never-arrived but under 7 days late
 *  - POLICY-PART-DMG-30      partial refund (50%) for damage within 30 days of delivery
 *  - POLICY-DMG-30-EXPIRED   damage reported more than 30 days after delivery
 *  - POLICY-RESHIP-WRONG     wrong item -> reship remedy (no cash refund)
 *  - POLICY-CANCEL-BEFORE-SHIP  cancellation allowed before the order ships
 *  - POLICY-CANCEL-AFTER-SHIP   cancellation refused after the order ships
 *  - POLICY-ALREADY-REMEDIED one refund, reshipment or cancellation per order
 *  - POLICY-NA-DELIVERED     never-arrived claim on an order recorded as delivered
 *  - POLICY-NOT-SHIPPED      delivery problem reported on an order that never shipped
 *  - POLICY-DELIVERED-60     hard cut-off: delivered more than 60 days ago
 *  - POLICY-NO-RULE          no policy covers this request
 */
export function checkRefundEligibility(
  order: OrderView,
  reason: RefundReason,
  now: Date,
): Eligibility {
  if (order.remedied || order.status === 'refunded' || order.status === 'cancelled') {
    return { eligible: false, maxRefundCents: 0, policyRule: 'POLICY-ALREADY-REMEDIED' };
  }

  const deliveredAt = order.deliveredAt ? new Date(order.deliveredAt) : null;
  const daysSinceDelivery = deliveredAt ? daysBetween(deliveredAt, now) : null;

  if (deliveredAt && daysSinceDelivery !== null && daysSinceDelivery > 60) {
    return { eligible: false, maxRefundCents: 0, policyRule: 'POLICY-DELIVERED-60' };
  }

  if (reason === 'never_arrived') {
    if (deliveredAt || order.status === 'delivered') {
      return { eligible: false, maxRefundCents: 0, policyRule: 'POLICY-NA-DELIVERED' };
    }
    if (order.status !== 'shipped') {
      return { eligible: false, maxRefundCents: 0, policyRule: 'POLICY-NOT-SHIPPED' };
    }
    const daysLate = order.daysLate ?? 0;
    if (daysLate >= 7) {
      return { eligible: true, maxRefundCents: order.totalCents, policyRule: 'POLICY-FULL-NA-7' };
    }
    return { eligible: false, maxRefundCents: 0, policyRule: 'POLICY-NA-WAIT-7' };
  }

  if (reason === 'damaged_item') {
    if (daysSinceDelivery !== null && daysSinceDelivery <= 30) {
      return {
        eligible: true,
        maxRefundCents: Math.round(order.totalCents / 2),
        policyRule: 'POLICY-PART-DMG-30',
      };
    }
    return { eligible: false, maxRefundCents: 0, policyRule: 'POLICY-DMG-30-EXPIRED' };
  }

  if (reason === 'wrong_item') {
    if (order.status !== 'shipped' && order.status !== 'delivered') {
      return { eligible: false, maxRefundCents: 0, policyRule: 'POLICY-NOT-SHIPPED' };
    }
    return { eligible: true, maxRefundCents: 0, policyRule: 'POLICY-RESHIP-WRONG' };
  }

  if (reason === 'cancel_request') {
    const cancellable = order.status === 'created' || order.status === 'paid';
    return cancellable
      ? { eligible: true, maxRefundCents: order.totalCents, policyRule: 'POLICY-CANCEL-BEFORE-SHIP' }
      : { eligible: false, maxRefundCents: 0, policyRule: 'POLICY-CANCEL-AFTER-SHIP' };
  }

  return { eligible: false, maxRefundCents: 0, policyRule: 'POLICY-NO-RULE' };
}
