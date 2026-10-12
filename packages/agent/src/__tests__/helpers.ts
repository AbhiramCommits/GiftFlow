import { StubChatModel, type TriageChatModel } from '../models';
import type { OrderView, TriageDeps } from '../types';

export interface NotificationRecord {
  orderId: string;
  template: string;
  vars: Record<string, unknown>;
}

export interface RefundRecord {
  orderId: string;
  amountCents: number;
}

export interface DepsHarness {
  deps: TriageDeps;
  notifications: NotificationRecord[];
  refunds: RefundRecord[];
  reships: string[];
  cancellations: string[];
}

export const FIXED_NOW = new Date('2025-02-01T00:00:00.000Z');

export function makeOrder(overrides: Partial<OrderView> = {}): OrderView {
  return {
    id: 'o_1',
    status: 'shipped',
    totalCents: 5000,
    createdAt: '2025-01-01T00:00:00.000Z',
    carrier: 'UPS',
    trackingNumber: '1Z-TRACK',
    ...overrides,
  };
}

export function makeHarness(
  order: OrderView,
  options: { daysLate?: number; model?: TriageChatModel } = {},
): DepsHarness {
  const notifications: NotificationRecord[] = [];
  const refunds: RefundRecord[] = [];
  const reships: string[] = [];
  const cancellations: string[] = [];
  const daysLate = options.daysLate ?? order.daysLate ?? 0;

  const deps: TriageDeps = {
    model: options.model ?? new StubChatModel(),
    getOrder: async (id) => (id === order.id ? { ...order, daysLate } : null),
    getShipmentStatus: async (_id, o) => ({
      carrier: o.carrier ?? 'UPS',
      trackingNumber: o.trackingNumber ?? '1Z-TRACK',
      lastScanAt: o.createdAt ?? null,
      daysLate,
    }),
    notify: async (orderId, template, vars) => {
      notifications.push({ orderId, template, vars });
      return { queued: true, messageId: `msg_${notifications.length}` };
    },
    actions: {
      refund: async (args) => {
        refunds.push(args);
        return { refundId: `rf_${refunds.length}` };
      },
      reship: async (args) => {
        reships.push(args.orderId);
        return { reshipmentId: `rs_${reships.length}` };
      },
      cancel: async (args) => {
        cancellations.push(args.orderId);
        return { cancelled: true };
      },
    },
    now: () => FIXED_NOW,
  };

  return { deps, notifications, refunds, reships, cancellations };
}
