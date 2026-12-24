import type {
  AgentRun,
  IssueStatus,
  IssueTicket,
  Notification,
  Order,
  User,
} from '../domain/schemas';

export interface Paginated<T> {
  items: T[];
  nextCursor?: string;
}

export interface ListOptions {
  limit?: number;
  cursor?: string;
}

export interface IssueListOptions extends ListOptions {
  status?: IssueStatus;
}

/**
 * Storage abstraction over Firestore. The in-memory implementation is used by
 * tests and the seed script so the API never needs network access to be
 * exercised.
 */
export interface Repo {
  getUser(uid: string): Promise<User | null>;
  upsertUser(user: User): Promise<User>;
  listUsers(): Promise<User[]>;

  createOrder(order: Order): Promise<Order>;
  getOrder(id: string): Promise<Order | null>;
  listOrdersByOwner(ownerUid: string, options?: ListOptions): Promise<Paginated<Order>>;
  listAllOrders(): Promise<Order[]>;
  updateOrder(id: string, patch: Partial<Order>): Promise<Order | null>;
  /** Atomically records the order's one remedy. False if it already had one. */
  claimRemedy(id: string, remedy: NonNullable<Order['remedy']>): Promise<boolean>;

  createIssue(issue: IssueTicket): Promise<IssueTicket>;
  getIssue(id: string): Promise<IssueTicket | null>;
  listIssues(options?: IssueListOptions): Promise<Paginated<IssueTicket>>;
  listAllIssues(): Promise<IssueTicket[]>;
  updateIssue(id: string, patch: Partial<IssueTicket>): Promise<IssueTicket | null>;

  createAgentRun(run: AgentRun): Promise<AgentRun>;
  getAgentRun(id: string): Promise<AgentRun | null>;
  listAgentRuns(): Promise<AgentRun[]>;
  updateAgentRun(id: string, patch: Partial<AgentRun>): Promise<AgentRun | null>;

  createNotification(notification: Notification): Promise<Notification>;
  listNotifications(orderId?: string): Promise<Notification[]>;
}
