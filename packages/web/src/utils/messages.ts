import type { AgentDecision } from '../api/types';

export function customerOutcomeMessage(decision: AgentDecision, escalated: boolean): string {
  if (escalated) {
    return 'A specialist is reviewing your request and will follow up with you shortly.';
  }
  switch (decision) {
    case 'auto_refund_full':
      return "Good news — we've issued a full refund for this order.";
    case 'auto_refund_partial':
      return "We've issued a partial refund for this order.";
    case 'reship':
      return "We're sending a replacement for this order.";
    case 'send_tracking_update':
      return "We've pulled the latest tracking details and sent them to you.";
    case 'cancel_order':
      return 'Your order has been cancelled.';
    case 'request_more_info':
      return 'We need a little more information — a specialist will follow up.';
    case 'escalate_to_human':
      return 'A specialist is reviewing your request and will follow up with you shortly.';
    default:
      return 'We received your report and are looking into it.';
  }
}
