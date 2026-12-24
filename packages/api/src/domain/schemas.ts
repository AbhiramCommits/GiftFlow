import { z } from 'zod';
import { CATALOG } from './catalog';

export const roleSchema = z.enum(['customer', 'staff']);

export const userSchema = z.object({
  uid: z.string().min(1),
  email: z.string().email(),
  displayName: z.string().min(1),
});

export const orderStatusSchema = z.enum([
  'created',
  'paid',
  'shipped',
  'delivered',
  'issue_open',
  'refunded',
  'cancelled',
]);

export const orderItemSchema = z.object({
  sku: z.string().min(1),
  name: z.string().min(1),
  qty: z.number().int().positive(),
  priceCents: z.number().int().nonnegative(),
});

export const orderSchema = z.object({
  id: z.string().min(1),
  ownerUid: z.string().min(1),
  recipientName: z.string().min(1),
  recipientEmail: z.string().email(),
  occasion: z.string().min(1),
  items: z.array(orderItemSchema).min(1),
  totalCents: z.number().int().nonnegative(),
  status: orderStatusSchema,
  createdAt: z.string().min(1),
  deliveredAt: z.string().optional(),
  carrier: z.string().optional(),
  trackingNumber: z.string().optional(),
  /** Status before the open issue, so the policy still knows if the order shipped. */
  statusBeforeIssue: orderStatusSchema.optional(),
  /** Set once, when the order is refunded, reshipped or cancelled. */
  remedy: z.enum(['refund', 'reship', 'cancel']).optional(),
});

export const issueStatusSchema = z.enum(['open', 'auto_resolved', 'escalated', 'overridden']);

export const issueChannelSchema = z.enum(['web', 'email', 'phone']);

export const issueTicketSchema = z.object({
  id: z.string().min(1),
  orderId: z.string().min(1),
  ownerUid: z.string().min(1),
  text: z.string().min(1),
  channel: issueChannelSchema,
  createdAt: z.string().min(1),
  status: issueStatusSchema,
  agentRunId: z.string().optional(),
});

export const agentDecisionSchema = z.enum([
  'auto_refund_full',
  'auto_refund_partial',
  'reship',
  'send_tracking_update',
  'cancel_order',
  'escalate_to_human',
  'request_more_info',
]);

export const agentStepSchema = z.object({
  node: z.string().min(1),
  inputSummary: z.string(),
  outputSummary: z.string(),
  ms: z.number().nonnegative(),
});

export const toolCallRecordSchema = z.object({
  name: z.string().min(1),
  args: z.unknown(),
  result: z.unknown(),
  durationMs: z.number().nonnegative(),
});

export const agentRunSchema = z.object({
  id: z.string().min(1),
  ticketId: z.string().min(1),
  orderId: z.string().min(1),
  startedAt: z.string().min(1),
  finishedAt: z.string().min(1),
  steps: z.array(agentStepSchema),
  decision: agentDecisionSchema,
  confidence: z.number().min(0).max(1),
  escalated: z.boolean(),
  toolCalls: z.array(toolCallRecordSchema),
  modelBackend: z.enum(['stub', 'openai']),
  classification: z.string().optional(),
  rationale: z.string().optional(),
  policyRuleIds: z.array(z.string()).default([]),
  overriddenBy: z.string().optional(),
  overrideDecision: agentDecisionSchema.optional(),
  overrideNote: z.string().optional(),
});

export const notificationSchema = z.object({
  id: z.string().min(1),
  orderId: z.string().min(1),
  template: z.string().min(1),
  vars: z.record(z.unknown()).default({}),
  createdAt: z.string().min(1),
});

export type Role = z.infer<typeof roleSchema>;
export type User = z.infer<typeof userSchema>;
export type OrderStatus = z.infer<typeof orderStatusSchema>;
export type OrderItem = z.infer<typeof orderItemSchema>;
export type Order = z.infer<typeof orderSchema>;
export type IssueStatus = z.infer<typeof issueStatusSchema>;
export type IssueChannel = z.infer<typeof issueChannelSchema>;
export type IssueTicket = z.infer<typeof issueTicketSchema>;
export type AgentDecision = z.infer<typeof agentDecisionSchema>;
export type AgentStep = z.infer<typeof agentStepSchema>;
export type ToolCallRecord = z.infer<typeof toolCallRecordSchema>;
export type AgentRun = z.infer<typeof agentRunSchema>;
export type Notification = z.infer<typeof notificationSchema>;

// ---- Request body schemas ----

export const createOrderBodySchema = z.object({
  recipientName: z.string().min(1).max(200),
  recipientEmail: z.string().email(),
  occasion: z.string().min(1).max(100),
  items: z
    .array(
      z.object({
        sku: z.string().refine((sku) => Object.hasOwn(CATALOG, sku), 'Unknown product'),
        qty: z.number().int().positive().max(99),
      }),
    )
    .min(1)
    .max(20),
});

export const createIssueBodySchema = z.object({
  text: z.string().min(3).max(4000),
  channel: issueChannelSchema.default('web'),
});

export const overrideBodySchema = z.object({
  decision: agentDecisionSchema,
  note: z.string().min(1).max(2000),
});

export const listOrdersQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  cursor: z.string().optional(),
});

export const listIssuesQuerySchema = z.object({
  status: issueStatusSchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  cursor: z.string().optional(),
});

export type CreateOrderBody = z.infer<typeof createOrderBodySchema>;
export type CreateIssueBody = z.infer<typeof createIssueBodySchema>;
export type OverrideBody = z.infer<typeof overrideBodySchema>;
