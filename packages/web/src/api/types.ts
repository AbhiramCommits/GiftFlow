export interface HealthResponse {
  status: string;
  version: string;
  uptimeSec: number;
}

export type OrderStatus =
  | 'created'
  | 'paid'
  | 'shipped'
  | 'delivered'
  | 'issue_open'
  | 'refunded'
  | 'cancelled';

export type IssueStatus = 'open' | 'auto_resolved' | 'escalated' | 'overridden';

export type AgentDecision =
  | 'auto_refund_full'
  | 'auto_refund_partial'
  | 'reship'
  | 'send_tracking_update'
  | 'cancel_order'
  | 'escalate_to_human'
  | 'request_more_info';

export interface OrderItem {
  sku: string;
  name: string;
  qty: number;
  priceCents: number;
}

export interface Order {
  id: string;
  ownerUid: string;
  recipientName: string;
  recipientEmail: string;
  occasion: string;
  items: OrderItem[];
  totalCents: number;
  status: OrderStatus;
  createdAt: string;
  deliveredAt?: string;
  carrier?: string;
  trackingNumber?: string;
}

export interface AgentRunSummary {
  decision: AgentDecision;
  confidence: number;
  escalated: boolean;
}

export interface IssueTicket {
  id: string;
  orderId: string;
  ownerUid: string;
  text: string;
  channel: string;
  createdAt: string;
  status: IssueStatus;
  agentRunId?: string;
  agentRun?: AgentRunSummary;
}

export interface AgentStep {
  node: string;
  inputSummary: string;
  outputSummary: string;
  ms: number;
}

export interface ToolCallRecord {
  name: string;
  args: unknown;
  result: unknown;
  durationMs: number;
}

export interface AgentRun {
  id: string;
  ticketId: string;
  orderId: string;
  startedAt: string;
  finishedAt: string;
  steps: AgentStep[];
  decision: AgentDecision;
  confidence: number;
  escalated: boolean;
  toolCalls: ToolCallRecord[];
  modelBackend: 'stub' | 'openai';
  classification?: string;
  rationale?: string;
  policyRuleIds: string[];
  overriddenBy?: string;
  overrideDecision?: AgentDecision;
  overrideNote?: string;
}

export interface ReplayResult {
  runId: string;
  decisionChanged: boolean;
  originalDecision: AgentDecision;
  replayedDecision: AgentDecision;
  confidenceDelta: number;
  policyRuleIds: string[];
  steps: AgentStep[];
}

export interface OverrideResult {
  run: AgentRun;
  issue: IssueTicket | null;
  order: Order | null;
}

export interface Metrics {
  totalIssues: number;
  issueCounts: Record<IssueStatus, number>;
  totalAgentRuns: number;
  autoResolutionRate: number;
  escalationRate: number;
  overrideRate: number;
  meanConfidence: number;
  latencyMs: { p50: number; p95: number };
}

export interface Paginated<T> {
  items: T[];
  nextCursor?: string;
}

export interface CreateOrderBody {
  recipientName: string;
  recipientEmail: string;
  occasion: string;
  items: OrderItem[];
}

export interface ReportIssueResult {
  issueId: string;
  agentRunId: string;
  decision: AgentDecision;
  escalated: boolean;
}
