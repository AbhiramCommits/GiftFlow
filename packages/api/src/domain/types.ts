export type {
  Role,
  User,
  OrderStatus,
  OrderItem,
  Order,
  IssueStatus,
  IssueChannel,
  IssueTicket,
  AgentDecision,
  AgentStep,
  ToolCallRecord,
  AgentRun,
  Notification,
  CreateOrderBody,
  CreateIssueBody,
  OverrideBody,
} from './schemas';

import type { Role } from './schemas';

export interface AuthUser {
  uid: string;
  email: string;
  role: Role;
}
