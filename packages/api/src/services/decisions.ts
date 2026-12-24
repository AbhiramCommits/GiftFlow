import type { AgentDecision, Order, OrderStatus } from '../domain/schemas';

/** The order's own status, ignoring that an issue is open on it. */
export function statusWithoutIssue(order: Order): OrderStatus {
  return order.status === 'issue_open' ? (order.statusBeforeIssue ?? 'issue_open') : order.status;
}

/** Order fields to write after an agent or staff decision. */
export function orderPatchForDecision(order: Order, decision: AgentDecision): Partial<Order> {
  switch (decision) {
    case 'auto_refund_full':
    case 'auto_refund_partial':
      return { status: 'refunded', remedy: 'refund' };
    case 'cancel_order':
      return { status: 'cancelled', remedy: 'cancel' };
    case 'reship':
      return { status: 'shipped', remedy: 'reship' };
    case 'send_tracking_update':
      return { status: statusWithoutIssue(order) };
    default:
      return { status: 'issue_open', statusBeforeIssue: statusWithoutIssue(order) };
  }
}
