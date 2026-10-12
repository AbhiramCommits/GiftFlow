import { tool } from '@langchain/core/tools';
import { z } from 'zod';
import type {
  Eligibility,
  OrderView,
  RefundReason,
  ShipmentStatus,
  ToolCallRecord,
  TriageDeps,
} from '../types';
import { checkRefundEligibility as evaluatePolicy } from './policy';

export const REFUND_REASONS = [
  'never_arrived',
  'damaged_item',
  'wrong_item',
  'late_delivery',
  'cancel_request',
  'other',
] as const;

export interface ToolRecorder {
  record(call: ToolCallRecord): void;
}

/**
 * Builds the typed tool layer. Each tool is a LangChain structured tool so the
 * agent could expose them to an LLM, but the graph invokes them directly and
 * records args/results/durations for replay.
 */
export function createTriageTools(deps: TriageDeps, recorder: ToolRecorder) {
  const now = deps.now ?? (() => new Date());

  async function tracked<T>(
    name: string,
    args: Record<string, unknown>,
    run: () => Promise<T>,
  ): Promise<T> {
    const start = Date.now();
    const result = await run();
    recorder.record({ name, args, result, durationMs: Date.now() - start });
    return result;
  }

  const lookupOrder = tool(
    async ({ orderId }: { orderId: string }): Promise<OrderView | null> =>
      tracked('lookupOrder', { orderId }, () => deps.getOrder(orderId)),
    {
      name: 'lookupOrder',
      description: 'Fetch a gift order snapshot by order id.',
      schema: z.object({ orderId: z.string().min(1) }),
    },
  );

  const getShipmentStatus = tool(
    async ({ orderId }: { orderId: string }): Promise<ShipmentStatus> =>
      tracked('getShipmentStatus', { orderId }, async () => {
        const order = await deps.getOrder(orderId);
        if (!order) throw new Error(`Order not found: ${orderId}`);
        return deps.getShipmentStatus(orderId, order);
      }),
    {
      name: 'getShipmentStatus',
      description: 'Return carrier, tracking, last scan, and days late for an order.',
      schema: z.object({ orderId: z.string().min(1) }),
    },
  );

  const checkRefundEligibility = tool(
    async ({ orderId, reason }: { orderId: string; reason: RefundReason }): Promise<Eligibility> =>
      tracked('checkRefundEligibility', { orderId, reason }, async () => {
        const order = await deps.getOrder(orderId);
        if (!order) throw new Error(`Order not found: ${orderId}`);
        return evaluatePolicy(order, reason, now());
      }),
    {
      name: 'checkRefundEligibility',
      description:
        'Evaluate the deterministic refund/reship policy and return eligibility, cap, and rule id.',
      schema: z.object({
        orderId: z.string().min(1),
        reason: z.enum(REFUND_REASONS),
      }),
    },
  );

  const notifyCustomer = tool(
    async ({
      orderId,
      template,
      vars,
    }: {
      orderId: string;
      template: string;
      vars: Record<string, unknown>;
    }) =>
      tracked('notifyCustomer', { orderId, template, vars }, () =>
        deps.notify(orderId, template, vars),
      ),
    {
      name: 'notifyCustomer',
      description:
        'Queue a customer notification (writes a notification record; does not send email).',
      schema: z.object({
        orderId: z.string().min(1),
        template: z.string().min(1),
        vars: z.record(z.unknown()).default({}),
      }),
    },
  );

  return { lookupOrder, getShipmentStatus, checkRefundEligibility, notifyCustomer };
}

export type TriageTools = ReturnType<typeof createTriageTools>;
