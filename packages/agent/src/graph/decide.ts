import type {
  ClassificationLabel,
  Decision,
  Eligibility,
  OrderView,
  PolicyConfig,
  RefundReason,
  ShipmentStatus,
} from '../types';

export function reasonForLabel(label: ClassificationLabel): RefundReason {
  switch (label) {
    case 'never_arrived':
    case 'damaged_item':
    case 'wrong_item':
    case 'late_delivery':
    case 'cancel_request':
      return label;
    default:
      return 'other';
  }
}

export interface DecideInput {
  label: ClassificationLabel;
  confidence: number;
  order: OrderView;
  shipment: ShipmentStatus;
  eligibility: Eligibility;
  policy: PolicyConfig;
}

export interface DecideOutput {
  decision: Decision;
  rationale: string;
  policyRuleIds: string[];
  escalate: boolean;
  escalateReason?: string;
  notes: string[];
}

/** What the action costs the shop. A reshipment gives away the goods a second time. */
function costCents(decision: Decision, eligibility: Eligibility, order: OrderView): number {
  if (decision === 'reship') return order.totalCents;
  if (decision === 'auto_refund_full' || decision === 'auto_refund_partial') {
    return eligibility.maxRefundCents;
  }
  if (decision === 'cancel_order') {
    return eligibility.maxRefundCents;
  }
  return 0;
}

function baseDecisionFor(
  label: ClassificationLabel,
  order: OrderView,
  eligibility: Eligibility,
): { decision: Decision; reason?: string } {
  if (eligibility.policyRule === 'POLICY-ALREADY-REMEDIED') {
    return {
      decision: 'escalate_to_human',
      reason: 'order was already refunded, reshipped or cancelled',
    };
  }
  switch (label) {
    case 'late_delivery':
      return { decision: 'send_tracking_update' };
    case 'damaged_item':
      return eligibility.eligible
        ? { decision: 'auto_refund_partial' }
        : { decision: 'escalate_to_human', reason: 'damage reported outside the 30-day window' };
    case 'wrong_item':
      return eligibility.eligible
        ? { decision: 'reship' }
        : { decision: 'escalate_to_human', reason: 'reship not permitted by policy' };
    case 'never_arrived':
      if (eligibility.eligible) return { decision: 'auto_refund_full' };
      if (eligibility.policyRule === 'POLICY-NOT-SHIPPED') {
        return { decision: 'escalate_to_human', reason: 'order has not shipped' };
      }
      if (order.status === 'delivered' || order.deliveredAt) {
        return {
          decision: 'escalate_to_human',
          reason: 'contradiction: delivery recorded but customer says not received',
        };
      }
      return { decision: 'send_tracking_update' };
    case 'cancel_request':
      return eligibility.eligible
        ? { decision: 'cancel_order' }
        : {
            decision: 'escalate_to_human',
            reason: 'order already shipped, cancellation needs a human',
          };
    case 'missing_items':
      return {
        decision: 'escalate_to_human',
        reason: 'part of the order is missing, and the policy covers only whole orders',
      };
    case 'address_change':
      return { decision: 'request_more_info' };
    case 'billing_question':
      return {
        decision: 'escalate_to_human',
        reason: 'billing questions are handled by a specialist',
      };
    default:
      return { decision: 'escalate_to_human', reason: 'no confident automated action available' };
  }
}

/**
 * Pure decision + escalation logic. Used identically by the graph's `decide`
 * node and by replay, keeping automated decisions explainable and deterministic.
 */
export function decide(input: DecideInput): DecideOutput {
  const { label, confidence, order, shipment, eligibility, policy } = input;
  const notes: string[] = [];
  const base = baseDecisionFor(label, order, eligibility);
  let decision = base.decision;
  let escalate = base.decision === 'escalate_to_human';
  let escalateReason = base.reason;

  const policyRuleIds = [eligibility.policyRule];

  if (!escalate && confidence < policy.confidenceThreshold) {
    escalate = true;
    escalateReason = `confidence ${confidence.toFixed(2)} below threshold ${policy.confidenceThreshold}`;
  }

  if (!escalate) {
    const amount = costCents(decision, eligibility, order);
    if (amount > policy.autoApproveCents) {
      escalate = true;
      escalateReason = `${decision} worth ${amount}¢ exceeds auto-approve cap ${policy.autoApproveCents}¢`;
    }
  }

  if (escalate) {
    decision = 'escalate_to_human';
    notes.push(`Escalated: ${escalateReason ?? 'manual review required'}`);
  }

  const evidenceBits = [
    `status=${order.status}`,
    `daysLate=${shipment.daysLate}`,
    `eligible=${eligibility.eligible}`,
    `rule=${eligibility.policyRule}`,
  ].join(', ');

  const rationale =
    `Classified as "${label}" (confidence ${confidence.toFixed(2)}). ` +
    `Policy rule ${eligibility.policyRule} -> eligible=${eligibility.eligible}, ` +
    `maxRefund=${eligibility.maxRefundCents}¢. Evidence: ${evidenceBits}. ` +
    (escalate
      ? `Routed to a human: ${escalateReason}.`
      : `Automated action "${decision}" applied.`);

  return { decision, rationale, policyRuleIds, escalate, escalateReason, notes };
}
