import type { AgentDecision, OrderStatus } from '../domain/schemas';

/** Maps an agent/staff decision onto the resulting order status. */
export function orderStatusForDecision(decision: AgentDecision): OrderStatus {
  switch (decision) {
    case 'auto_refund_full':
    case 'auto_refund_partial':
      return 'refunded';
    case 'cancel_order':
      return 'cancelled';
    case 'reship':
    case 'send_tracking_update':
      return 'shipped';
    case 'escalate_to_human':
    case 'request_more_info':
      return 'issue_open';
    default:
      return 'issue_open';
  }
}
