import { randomUUID } from 'node:crypto';
import {
  createModelFromEnv,
  replayRun as replayAgentRun,
  runTriage,
  type OrderView,
  type TriageChatModel,
  type TriageDeps,
} from '@giftflow/agent';
import type { AgentService } from '../deps';
import { NotFoundError } from '../domain/errors';
import { agentRunSchema, type IssueStatus, type Notification, type Order } from '../domain/schemas';
import type { Repo } from '../repos/repo';
import { orderPatchForDecision, statusWithoutIssue } from './decisions';

const EXPECTED_DELIVERY_DAYS = 5;
const DAY_MS = 86_400_000;

export interface AgentServiceOptions {
  repo: Repo;
  model?: TriageChatModel;
  now?: () => Date;
  confidenceThreshold?: number;
  autoApproveCents?: number;
}

/** Derives the agent's decoupled order view from a stored order. */
export function toOrderView(order: Order, now: Date): OrderView {
  const createdAtMs = order.createdAt ? Date.parse(order.createdAt) : Number.NaN;
  const expectedMs = Number.isFinite(createdAtMs)
    ? createdAtMs + EXPECTED_DELIVERY_DAYS * DAY_MS
    : Number.NaN;
  const daysLate = Number.isFinite(expectedMs)
    ? Math.max(0, Math.floor((now.getTime() - expectedMs) / DAY_MS))
    : 0;
  return {
    id: order.id,
    status: statusWithoutIssue(order),
    remedied: order.remedy !== undefined,
    totalCents: order.totalCents,
    createdAt: order.createdAt,
    deliveredAt: order.deliveredAt,
    carrier: order.carrier,
    trackingNumber: order.trackingNumber,
    expectedDeliveryAt: Number.isFinite(expectedMs)
      ? new Date(expectedMs).toISOString()
      : undefined,
    daysLate,
    items: order.items,
  };
}

/**
 * Owns persistence and side effects around the pure agent: builds triage deps
 * from the repo, stores the AgentRun, and updates issue + order status.
 */
export function createAgentService(options: AgentServiceOptions): AgentService {
  const { repo } = options;
  const now = options.now ?? (() => new Date());
  const model = options.model ?? createModelFromEnv();

  async function claim(orderId: string, remedy: NonNullable<Order['remedy']>): Promise<void> {
    if (!(await repo.claimRemedy(orderId, remedy))) {
      throw new Error('order was already refunded, reshipped or cancelled');
    }
  }

  function buildDeps(): TriageDeps {
    return {
      model,
      getOrder: async (id) => {
        const order = await repo.getOrder(id);
        return order ? toOrderView(order, now()) : null;
      },
      getShipmentStatus: async (_id, order) => ({
        carrier: order.carrier ?? 'Unknown',
        trackingNumber: order.trackingNumber ?? 'N/A',
        lastScanAt: order.createdAt ?? null,
        daysLate: order.daysLate ?? 0,
      }),
      notify: async (orderId, template, vars) => {
        const id = randomUUID();
        const notification: Notification = {
          id,
          orderId,
          template,
          vars,
          createdAt: now().toISOString(),
        };
        await repo.createNotification(notification);
        return { queued: true, messageId: id };
      },
      actions: {
        refund: async ({ orderId, amountCents }) => {
          await claim(orderId, 'refund');
          const id = randomUUID();
          await repo.createNotification({
            id,
            orderId,
            template: 'refund_processed',
            vars: { amountCents },
            createdAt: now().toISOString(),
          });
          return { refundId: id };
        },
        reship: async ({ orderId }) => {
          await claim(orderId, 'reship');
          const id = randomUUID();
          await repo.createNotification({
            id,
            orderId,
            template: 'reship_created',
            vars: {},
            createdAt: now().toISOString(),
          });
          return { reshipmentId: id };
        },
        cancel: async ({ orderId }) => {
          await claim(orderId, 'cancel');
          const id = randomUUID();
          await repo.createNotification({
            id,
            orderId,
            template: 'order_cancelled',
            vars: {},
            createdAt: now().toISOString(),
          });
          return { cancelled: true };
        },
        sendTrackingUpdate: async ({ orderId }) => {
          const id = randomUUID();
          await repo.createNotification({
            id,
            orderId,
            template: 'tracking_update',
            vars: {},
            createdAt: now().toISOString(),
          });
          return { sent: true };
        },
      },
      policy: {
        confidenceThreshold: options.confidenceThreshold ?? 0.65,
        autoApproveCents: options.autoApproveCents ?? 7500,
      },
      now,
    };
  }

  return {
    async triageIssue(input) {
      const order = await repo.getOrder(input.orderId);
      if (!order) throw new NotFoundError('Order not found');

      const run = await runTriage(
        {
          id: input.issueId,
          orderId: input.orderId,
          ownerUid: input.ownerUid,
          text: input.text,
          channel: 'web',
        },
        buildDeps(),
      );

      const stored = agentRunSchema.parse(run);
      await repo.createAgentRun(stored);

      const issueStatus: IssueStatus = run.escalated ? 'escalated' : 'auto_resolved';
      await repo.updateIssue(input.issueId, { status: issueStatus, agentRunId: run.id });

      const updated = await repo.updateOrder(
        input.orderId,
        orderPatchForDecision(order, run.decision),
      );
      const orderStatus = updated?.status ?? order.status;

      return {
        agentRunId: run.id,
        decision: run.decision,
        escalated: run.escalated,
        issueStatus,
        orderStatus,
      };
    },

    async replayRun(runId) {
      const run = await repo.getAgentRun(runId);
      if (!run) throw new NotFoundError('Agent run not found');
      const result = replayAgentRun({
        id: run.id,
        decision: run.decision,
        confidence: run.confidence,
        classification: run.classification,
        toolCalls: run.toolCalls.map((call) => ({
          name: call.name,
          args: (call.args ?? {}) as Record<string, unknown>,
          result: call.result,
          durationMs: call.durationMs,
        })),
      });
      return {
        runId: result.runId,
        decisionChanged: result.decisionChanged,
        originalDecision: result.originalDecision,
        replayedDecision: result.replayedDecision,
        confidenceDelta: result.confidenceDelta,
        policyRuleIds: result.policyRuleIds,
        steps: result.steps,
      };
    },
  };
}
