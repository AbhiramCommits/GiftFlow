export type ClassificationLabel =
  | 'late_delivery'
  | 'damaged_item'
  | 'wrong_item'
  | 'missing_items'
  | 'never_arrived'
  | 'cancel_request'
  | 'address_change'
  | 'billing_question'
  | 'other';

export const CLASSIFICATION_LABELS: ClassificationLabel[] = [
  'late_delivery',
  'damaged_item',
  'wrong_item',
  'missing_items',
  'never_arrived',
  'cancel_request',
  'address_change',
  'billing_question',
  'other',
];

export type Decision =
  | 'auto_refund_full'
  | 'auto_refund_partial'
  | 'reship'
  | 'send_tracking_update'
  | 'cancel_order'
  | 'escalate_to_human'
  | 'request_more_info';

export type OrderStatus =
  | 'created'
  | 'paid'
  | 'shipped'
  | 'delivered'
  | 'issue_open'
  | 'refunded'
  | 'cancelled';

export type ModelBackend = 'stub' | 'openai';

export interface Ticket {
  id: string;
  orderId: string;
  ownerUid: string;
  text: string;
  channel?: string;
  createdAt?: string;
}

export interface OrderItemView {
  sku: string;
  name: string;
  qty: number;
  priceCents: number;
}

/** Minimal order snapshot the agent needs; decoupled from the API's Order. */
export interface OrderView {
  id: string;
  status: OrderStatus;
  totalCents: number;
  createdAt?: string;
  deliveredAt?: string;
  carrier?: string;
  trackingNumber?: string;
  expectedDeliveryAt?: string;
  /** Pre-computed lateness in days, if known by the caller. */
  daysLate?: number;
  /** True once the order was refunded, reshipped or cancelled. */
  remedied?: boolean;
  items?: OrderItemView[];
}

export interface ShipmentStatus {
  carrier: string;
  trackingNumber: string;
  lastScanAt: string | null;
  daysLate: number;
}

export type RefundReason =
  | 'never_arrived'
  | 'damaged_item'
  | 'wrong_item'
  | 'late_delivery'
  | 'cancel_request'
  | 'other';

export interface Eligibility {
  eligible: boolean;
  maxRefundCents: number;
  policyRule: string;
}

export interface Classification {
  label: ClassificationLabel;
  confidence: number;
  rationale: string;
}

export interface ToolCallRecord {
  name: string;
  args: Record<string, unknown>;
  result: unknown;
  durationMs: number;
}

export interface StepRecord {
  node: string;
  inputSummary: string;
  outputSummary: string;
  ms: number;
}

export interface Evidence {
  source: string;
  summary: string;
}

export interface AgentRunResult {
  id: string;
  ticketId: string;
  orderId: string;
  startedAt: string;
  finishedAt: string;
  steps: StepRecord[];
  decision: Decision;
  confidence: number;
  escalated: boolean;
  toolCalls: ToolCallRecord[];
  modelBackend: ModelBackend;
  classification: ClassificationLabel;
  rationale: string;
  policyRuleIds: string[];
  notes: string[];
}

export interface PolicyConfig {
  confidenceThreshold: number;
  autoApproveCents: number;
}

export const DEFAULT_POLICY: PolicyConfig = {
  confidenceThreshold: 0.65,
  autoApproveCents: 7500,
};

export interface NotificationResult {
  queued: true;
  messageId: string;
}

export interface ActionHandlers {
  refund?: (args: { orderId: string; amountCents: number }) => Promise<{ refundId: string }>;
  reship?: (args: { orderId: string }) => Promise<{ reshipmentId: string }>;
  cancel?: (args: { orderId: string }) => Promise<{ cancelled: true }>;
  sendTrackingUpdate?: (args: { orderId: string }) => Promise<{ sent: true }>;
}

export interface TriageDeps {
  model: import('./models/chatModel').TriageChatModel;
  getOrder: (orderId: string) => Promise<OrderView | null>;
  getShipmentStatus: (orderId: string, order: OrderView) => Promise<ShipmentStatus>;
  notify: (orderId: string, template: string, vars: Record<string, unknown>) => Promise<NotificationResult>;
  actions?: ActionHandlers;
  policy?: Partial<PolicyConfig>;
  now?: () => Date;
  /** Replaces the built-in classifier prompt, for comparing prompt versions. */
  classifyPrompt?: string;
  /** Checks on the message and the claim before money or goods move. On unless set to false. */
  checkClaims?: boolean;
  /** Retry/timeout knobs for model calls. */
  modelRetry?: { attempts?: number; timeoutMs?: number; backoffMs?: number };
}
