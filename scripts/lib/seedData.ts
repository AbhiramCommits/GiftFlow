import type {
  AgentRun,
  IssueStatus,
  IssueTicket,
  Order,
  OrderStatus,
  User,
} from '../../packages/api/src/domain/schemas';

export interface SeedDataset {
  users: User[];
  orders: Order[];
  issues: IssueTicket[];
  agentRuns: AgentRun[];
}

interface CatalogItem {
  sku: string;
  name: string;
  priceCents: number;
}

const CATALOG: CatalogItem[] = [
  { sku: 'GFT-COFFEE', name: 'Artisan Coffee Sampler', priceCents: 3499 },
  { sku: 'GFT-CANDLE', name: 'Soy Candle Trio', priceCents: 2899 },
  { sku: 'GFT-CHOC', name: 'Belgian Chocolate Box', priceCents: 4599 },
  { sku: 'GFT-PLANT', name: 'Potted Succulent', priceCents: 1999 },
  { sku: 'GFT-BOOK', name: 'Bestseller Book Bundle', priceCents: 5299 },
];

const OCCASIONS = [
  'birthday',
  'anniversary',
  'thank_you',
  'congratulations',
  'get_well',
  'holiday',
];

const ORDER_STATUSES: OrderStatus[] = [
  'delivered',
  'delivered',
  'delivered',
  'shipped',
  'paid',
  'created',
  'issue_open',
  'refunded',
  'cancelled',
];

const ISSUE_TEXTS = [
  'My package was supposed to arrive three days ago and tracking has not moved.',
  'The mug arrived shattered even though the box looked fine.',
  'I received a candle instead of the chocolate box I ordered.',
  'It has been over a week and my gift never arrived.',
  'Please cancel this order, I ordered the wrong thing.',
  'Can you change the delivery address before it ships?',
  'I was charged twice for this order, please check my billing.',
  'Something is wrong with my delivery but I am not sure what.',
];

/** Deterministic PRNG so seeded data is reproducible across machines. */
function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function iso(basedays: number, hours: number): string {
  const base = Date.UTC(2025, 0, 1, 12, 0, 0);
  return new Date(base + basedays * 86_400_000 + hours * 3_600_000).toISOString();
}

export function buildSeedDataset(): SeedDataset {
  const rand = mulberry32(1337);

  const users: User[] = [
    { uid: 'u_ava', email: 'ava@example.com', displayName: 'Ava Chen' },
    { uid: 'u_ben', email: 'ben@example.com', displayName: 'Ben Ortiz' },
    { uid: 'u_staff', email: 'staff@giftflow.example', displayName: 'Sam Reyes (Ops)' },
  ];

  const carriers = ['UPS', 'FedEx', 'USPS', 'DHL'];
  const orders: Order[] = [];
  const issues: IssueTicket[] = [];
  const agentRuns: AgentRun[] = [];

  for (let i = 0; i < 40; i += 1) {
    const status = ORDER_STATUSES[i % ORDER_STATUSES.length]!;
    const ownerUid = i % 2 === 0 ? 'u_ava' : 'u_ben';
    const itemCount = 1 + Math.floor(rand() * 2);
    const items = Array.from({ length: itemCount }, () => {
      const catalogItem = CATALOG[Math.floor(rand() * CATALOG.length)]!;
      const qty = 1 + Math.floor(rand() * 2);
      return {
        sku: catalogItem.sku,
        name: catalogItem.name,
        qty,
        priceCents: catalogItem.priceCents,
      };
    });
    const totalCents = items.reduce((sum, item) => sum + item.qty * item.priceCents, 0);
    const createdAt = iso(i, i % 12);
    const order: Order = {
      id: `o_${String(i + 1).padStart(3, '0')}`,
      ownerUid,
      recipientName: ['Jordan', 'Priya', 'Marco', 'Sofia', 'Liam'][i % 5]!,
      recipientEmail: `recipient${i}@example.com`,
      occasion: OCCASIONS[i % OCCASIONS.length]!,
      items,
      totalCents,
      status,
      createdAt,
      carrier: status === 'shipped' || status === 'delivered' ? carriers[i % carriers.length] : undefined,
      trackingNumber:
        status === 'shipped' || status === 'delivered' ? `1Z${100000 + i}GF` : undefined,
      deliveredAt:
        status === 'delivered' ? iso(i, 6) : undefined,
    };
    orders.push(order);
  }

  // Issues on a subset of orders with a spread of statuses.
  const issueStatuses: IssueStatus[] = [
    'auto_resolved',
    'escalated',
    'overridden',
    'open',
    'auto_resolved',
    'escalated',
    'auto_resolved',
    'open',
  ];
  for (let i = 0; i < issueStatuses.length; i += 1) {
    const order = orders[(i * 4) % orders.length]!;
    const createdAt = iso(50 + i, i);
    const issueId = `i_${String(i + 1).padStart(3, '0')}`;
    const status = issueStatuses[i]!;
    const hasRun = status !== 'open';
    const runId = `r_${String(i + 1).padStart(3, '0')}`;
    const issue: IssueTicket = {
      id: issueId,
      orderId: order.id,
      ownerUid: order.ownerUid,
      text: ISSUE_TEXTS[i % ISSUE_TEXTS.length]!,
      channel: 'web',
      createdAt,
      status,
      agentRunId: hasRun ? runId : undefined,
    };
    issues.push(issue);

    if (hasRun) {
      const decision =
        status === 'auto_resolved'
          ? i % 2 === 0
            ? 'auto_refund_full'
            : 'send_tracking_update'
          : status === 'overridden'
            ? 'auto_refund_partial'
            : 'escalate_to_human';
      const confidence = status === 'escalated' ? 0.52 : 0.86;
      const startedAt = createdAt;
      const finishedAt = new Date(Date.parse(createdAt) + 420 + i * 15).toISOString();
      const run: AgentRun = {
        id: runId,
        ticketId: issueId,
        orderId: order.id,
        startedAt,
        finishedAt,
        steps: [
          { node: 'classify', inputSummary: 'issue text', outputSummary: 'classified', ms: 40 },
          { node: 'gather', inputSummary: 'tools', outputSummary: 'evidence', ms: 120 },
          { node: 'decide', inputSummary: 'evidence', outputSummary: decision, ms: 30 },
        ],
        decision,
        confidence,
        escalated: status === 'escalated',
        toolCalls: [],
        modelBackend: 'stub',
        classification: 'other',
        rationale: 'Seeded example run.',
        overriddenBy: status === 'overridden' ? 'u_staff' : undefined,
        overrideDecision: status === 'overridden' ? 'auto_refund_partial' : undefined,
        overrideNote: status === 'overridden' ? 'Approved partial after manual review.' : undefined,
      };
      agentRuns.push(run);
    }
  }

  return { users, orders, issues, agentRuns };
}
