import type { AgentDecision, IssueStatus, OrderStatus } from '../api/types';

const ORDER_LABELS: Record<OrderStatus, string> = {
  created: 'Created',
  paid: 'Paid',
  shipped: 'Shipped',
  delivered: 'Delivered',
  issue_open: 'Issue open',
  refunded: 'Refunded',
  cancelled: 'Cancelled',
};

const ISSUE_LABELS: Record<IssueStatus, string> = {
  open: 'Open',
  auto_resolved: 'Auto-resolved',
  escalated: 'Escalated',
  overridden: 'Overridden',
};

export function OrderStatusBadge({ status }: { status: OrderStatus }): JSX.Element {
  return <span className={`badge badge-order-${status}`}>{ORDER_LABELS[status]}</span>;
}

export function IssueStatusBadge({ status }: { status: IssueStatus }): JSX.Element {
  return <span className={`badge badge-issue-${status}`}>{ISSUE_LABELS[status]}</span>;
}

export function ConfidenceBadge({ confidence }: { confidence: number }): JSX.Element {
  const level = confidence >= 0.75 ? 'high' : confidence >= 0.5 ? 'medium' : 'low';
  return (
    <span className={`badge badge-conf-${level}`} title={`confidence ${confidence.toFixed(2)}`}>
      {confidence.toFixed(2)}
    </span>
  );
}

export function decisionLabel(decision: AgentDecision): string {
  return decision.replace(/_/g, ' ');
}
