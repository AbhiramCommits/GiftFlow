import type { AgentRun, IssueTicket, Notification, Order, User } from '../domain/schemas';
import type { IssueListOptions, ListOptions, Paginated, Repo } from './repo';

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function paginate<T>(
  sorted: T[],
  cursorOf: (item: T) => string,
  options: ListOptions = {},
): Paginated<T> {
  const limit = options.limit ?? 20;
  let start = 0;
  if (options.cursor) {
    const idx = sorted.findIndex((item) => cursorOf(item) === options.cursor);
    start = idx >= 0 ? idx + 1 : 0;
  }
  const slice = sorted.slice(start, start + limit);
  const hasMore = sorted.length > start + limit;
  const result: Paginated<T> = { items: slice.map(clone) };
  const last = slice[slice.length - 1];
  if (hasMore && last) {
    result.nextCursor = cursorOf(last);
  }
  return result;
}

export class InMemoryRepo implements Repo {
  private readonly users = new Map<string, User>();
  private readonly orders = new Map<string, Order>();
  private readonly issues = new Map<string, IssueTicket>();
  private readonly runs = new Map<string, AgentRun>();
  private readonly notifications = new Map<string, Notification>();

  async getUser(uid: string): Promise<User | null> {
    const user = this.users.get(uid);
    return user ? clone(user) : null;
  }

  async upsertUser(user: User): Promise<User> {
    this.users.set(user.uid, clone(user));
    return clone(user);
  }

  async listUsers(): Promise<User[]> {
    return [...this.users.values()].map(clone);
  }

  async createOrder(order: Order): Promise<Order> {
    this.orders.set(order.id, clone(order));
    return clone(order);
  }

  async getOrder(id: string): Promise<Order | null> {
    const order = this.orders.get(id);
    return order ? clone(order) : null;
  }

  async listOrdersByOwner(ownerUid: string, options: ListOptions = {}): Promise<Paginated<Order>> {
    const sorted = [...this.orders.values()]
      .filter((o) => o.ownerUid === ownerUid)
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));
    return paginate(sorted, (o) => o.createdAt, options);
  }

  async listAllOrders(): Promise<Order[]> {
    return [...this.orders.values()].map(clone);
  }

  async updateOrder(id: string, patch: Partial<Order>): Promise<Order | null> {
    const existing = this.orders.get(id);
    if (!existing) return null;
    const updated = { ...existing, ...patch, id: existing.id };
    this.orders.set(id, updated);
    return clone(updated);
  }

  async claimRemedy(id: string, remedy: NonNullable<Order['remedy']>): Promise<boolean> {
    const existing = this.orders.get(id);
    if (!existing || existing.remedy) return false;
    this.orders.set(id, { ...existing, remedy });
    return true;
  }

  async createIssue(issue: IssueTicket): Promise<IssueTicket> {
    this.issues.set(issue.id, clone(issue));
    return clone(issue);
  }

  async getIssue(id: string): Promise<IssueTicket | null> {
    const issue = this.issues.get(id);
    return issue ? clone(issue) : null;
  }

  async listIssues(options: IssueListOptions = {}): Promise<Paginated<IssueTicket>> {
    const sorted = [...this.issues.values()]
      .filter((i) => (options.status ? i.status === options.status : true))
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));
    return paginate(sorted, (i) => i.createdAt, options);
  }

  async listAllIssues(): Promise<IssueTicket[]> {
    return [...this.issues.values()].map(clone);
  }

  async updateIssue(id: string, patch: Partial<IssueTicket>): Promise<IssueTicket | null> {
    const existing = this.issues.get(id);
    if (!existing) return null;
    const updated = { ...existing, ...patch, id: existing.id };
    this.issues.set(id, updated);
    return clone(updated);
  }

  async createAgentRun(run: AgentRun): Promise<AgentRun> {
    this.runs.set(run.id, clone(run));
    return clone(run);
  }

  async getAgentRun(id: string): Promise<AgentRun | null> {
    const run = this.runs.get(id);
    return run ? clone(run) : null;
  }

  async listAgentRuns(): Promise<AgentRun[]> {
    return [...this.runs.values()]
      .sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1))
      .map(clone);
  }

  async updateAgentRun(id: string, patch: Partial<AgentRun>): Promise<AgentRun | null> {
    const existing = this.runs.get(id);
    if (!existing) return null;
    const updated = { ...existing, ...patch, id: existing.id };
    this.runs.set(id, updated);
    return clone(updated);
  }

  async createNotification(notification: Notification): Promise<Notification> {
    this.notifications.set(notification.id, clone(notification));
    return clone(notification);
  }

  async listNotifications(orderId?: string): Promise<Notification[]> {
    return [...this.notifications.values()]
      .filter((n) => (orderId ? n.orderId === orderId : true))
      .map(clone);
  }
}
