export const COLLECTIONS = {
  users: 'users',
  orders: 'orders',
  issues: 'issues',
  agentRuns: 'agentRuns',
  notifications: 'notifications',
} as const;

export type CollectionName = (typeof COLLECTIONS)[keyof typeof COLLECTIONS];
