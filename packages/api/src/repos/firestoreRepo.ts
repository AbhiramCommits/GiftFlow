import type { CollectionReference, Firestore, Query } from 'firebase-admin/firestore';
import { COLLECTIONS } from '../domain/collections';
import {
  agentRunSchema,
  issueTicketSchema,
  notificationSchema,
  orderSchema,
  userSchema,
  type AgentRun,
  type IssueTicket,
  type Notification,
  type Order,
  type User,
} from '../domain/schemas';
import type { IssueListOptions, ListOptions, Paginated, Repo } from './repo';

type FirestoreFactory = () => Firestore;

/** Strip the immutable `id` field before writing a partial update. */
function withoutId<T extends { id: string }>(patch: Partial<T>): Record<string, unknown> {
  const copy: Record<string, unknown> = { ...patch };
  delete copy.id;
  return copy;
}

export class FirestoreRepo implements Repo {
  constructor(private readonly dbFactory: FirestoreFactory) {}

  private get db(): Firestore {
    return this.dbFactory();
  }

  private col(name: string): CollectionReference {
    return this.db.collection(name);
  }

  async getUser(uid: string): Promise<User | null> {
    const snap = await this.col(COLLECTIONS.users).doc(uid).get();
    if (!snap.exists) return null;
    return userSchema.parse({ ...(snap.data() ?? {}), uid: snap.id });
  }

  async upsertUser(user: User): Promise<User> {
    await this.col(COLLECTIONS.users).doc(user.uid).set(user, { merge: true });
    return user;
  }

  async listUsers(): Promise<User[]> {
    const snap = await this.col(COLLECTIONS.users).get();
    return snap.docs.map((doc) => userSchema.parse({ ...(doc.data() ?? {}), uid: doc.id }));
  }

  async createOrder(order: Order): Promise<Order> {
    await this.col(COLLECTIONS.orders).doc(order.id).set(order);
    return order;
  }

  async getOrder(id: string): Promise<Order | null> {
    const snap = await this.col(COLLECTIONS.orders).doc(id).get();
    if (!snap.exists) return null;
    return orderSchema.parse({ ...(snap.data() ?? {}), id: snap.id });
  }

  async listOrdersByOwner(ownerUid: string, options: ListOptions = {}): Promise<Paginated<Order>> {
    const limit = options.limit ?? 20;
    let query: Query = this.col(COLLECTIONS.orders)
      .where('ownerUid', '==', ownerUid)
      .orderBy('createdAt', 'desc');
    if (options.cursor) query = query.startAfter(options.cursor);
    const snap = await query.limit(limit + 1).get();
    const docs = snap.docs.slice(0, limit);
    const items = docs.map((doc) => orderSchema.parse({ ...(doc.data() ?? {}), id: doc.id }));
    const result: Paginated<Order> = { items };
    const lastDoc = docs[docs.length - 1];
    if (snap.docs.length > limit && lastDoc) {
      result.nextCursor = lastDoc.get('createdAt') as string;
    }
    return result;
  }

  async listAllOrders(): Promise<Order[]> {
    const snap = await this.col(COLLECTIONS.orders).orderBy('createdAt', 'desc').get();
    return snap.docs.map((doc) => orderSchema.parse({ ...(doc.data() ?? {}), id: doc.id }));
  }

  async updateOrder(id: string, patch: Partial<Order>): Promise<Order | null> {
    const ref = this.col(COLLECTIONS.orders).doc(id);
    const snap = await ref.get();
    if (!snap.exists) return null;
    await ref.set(withoutId(patch), { merge: true });
    const updated = await ref.get();
    return orderSchema.parse({ ...(updated.data() ?? {}), id });
  }

  async claimRemedy(id: string, remedy: NonNullable<Order['remedy']>): Promise<boolean> {
    const ref = this.col(COLLECTIONS.orders).doc(id);
    return this.db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists || snap.get('remedy')) return false;
      tx.update(ref, { remedy });
      return true;
    });
  }

  async createIssue(issue: IssueTicket): Promise<IssueTicket> {
    await this.col(COLLECTIONS.issues).doc(issue.id).set(issue);
    return issue;
  }

  async getIssue(id: string): Promise<IssueTicket | null> {
    const snap = await this.col(COLLECTIONS.issues).doc(id).get();
    if (!snap.exists) return null;
    return issueTicketSchema.parse({ ...(snap.data() ?? {}), id: snap.id });
  }

  async listIssues(options: IssueListOptions = {}): Promise<Paginated<IssueTicket>> {
    const limit = options.limit ?? 20;
    let query: Query = this.col(COLLECTIONS.issues);
    if (options.status) query = query.where('status', '==', options.status);
    query = query.orderBy('createdAt', 'desc');
    if (options.cursor) query = query.startAfter(options.cursor);
    const snap = await query.limit(limit + 1).get();
    const docs = snap.docs.slice(0, limit);
    const items = docs.map((doc) => issueTicketSchema.parse({ ...(doc.data() ?? {}), id: doc.id }));
    const result: Paginated<IssueTicket> = { items };
    const lastDoc = docs[docs.length - 1];
    if (snap.docs.length > limit && lastDoc) {
      result.nextCursor = lastDoc.get('createdAt') as string;
    }
    return result;
  }

  async listAllIssues(): Promise<IssueTicket[]> {
    const snap = await this.col(COLLECTIONS.issues).orderBy('createdAt', 'desc').get();
    return snap.docs.map((doc) => issueTicketSchema.parse({ ...(doc.data() ?? {}), id: doc.id }));
  }

  async updateIssue(id: string, patch: Partial<IssueTicket>): Promise<IssueTicket | null> {
    const ref = this.col(COLLECTIONS.issues).doc(id);
    const snap = await ref.get();
    if (!snap.exists) return null;
    await ref.set(withoutId(patch), { merge: true });
    const updated = await ref.get();
    return issueTicketSchema.parse({ ...(updated.data() ?? {}), id });
  }

  async createAgentRun(run: AgentRun): Promise<AgentRun> {
    await this.col(COLLECTIONS.agentRuns).doc(run.id).set(run);
    return run;
  }

  async getAgentRun(id: string): Promise<AgentRun | null> {
    const snap = await this.col(COLLECTIONS.agentRuns).doc(id).get();
    if (!snap.exists) return null;
    return agentRunSchema.parse({ ...(snap.data() ?? {}), id: snap.id });
  }

  async listAgentRuns(): Promise<AgentRun[]> {
    const snap = await this.col(COLLECTIONS.agentRuns).orderBy('startedAt', 'desc').get();
    return snap.docs.map((doc) => agentRunSchema.parse({ ...(doc.data() ?? {}), id: doc.id }));
  }

  async updateAgentRun(id: string, patch: Partial<AgentRun>): Promise<AgentRun | null> {
    const ref = this.col(COLLECTIONS.agentRuns).doc(id);
    const snap = await ref.get();
    if (!snap.exists) return null;
    await ref.set(withoutId(patch), { merge: true });
    const updated = await ref.get();
    return agentRunSchema.parse({ ...(updated.data() ?? {}), id });
  }

  async createNotification(notification: Notification): Promise<Notification> {
    await this.col(COLLECTIONS.notifications).doc(notification.id).set(notification);
    return notification;
  }

  async listNotifications(orderId?: string): Promise<Notification[]> {
    let query: Query = this.col(COLLECTIONS.notifications);
    if (orderId) query = query.where('orderId', '==', orderId);
    const snap = await query.orderBy('createdAt', 'desc').get();
    return snap.docs.map((doc) => notificationSchema.parse({ ...(doc.data() ?? {}), id: doc.id }));
  }
}
