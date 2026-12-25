import type {
  AgentRun,
  CreateOrderBody,
  HealthResponse,
  IssueStatus,
  IssueTicket,
  Metrics,
  Order,
  OverrideResult,
  Paginated,
  ReplayResult,
  ReportIssueResult,
  AgentDecision,
} from './types';
import { ApiError } from './errors';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8080';

export type TokenProvider = () => Promise<string | null>;

export interface OverrideInput {
  decision: AgentDecision;
  note: string;
}

export interface ApiClient {
  readonly baseUrl: string;
  getHealth(signal?: AbortSignal): Promise<HealthResponse>;
  createOrder(body: CreateOrderBody): Promise<Order>;
  listOrders(options?: { limit?: number; cursor?: string }): Promise<Paginated<Order>>;
  getOrder(id: string): Promise<Order>;
  reportIssue(orderId: string, body: { text: string; channel?: string }): Promise<ReportIssueResult>;
  listIssues(options?: {
    status?: IssueStatus;
    limit?: number;
    cursor?: string;
  }): Promise<Paginated<IssueTicket>>;
  getAgentRun(id: string): Promise<AgentRun>;
  replayRun(id: string): Promise<ReplayResult>;
  overrideRun(id: string, body: OverrideInput): Promise<OverrideResult>;
  getMetrics(): Promise<Metrics>;
}

interface ErrorEnvelope {
  error?: { code?: string; message?: string; details?: unknown };
}

export function createApiClient(
  getToken: TokenProvider,
  baseUrl: string = API_BASE_URL,
): ApiClient {
  async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const token = await getToken();
    const headers: Record<string, string> = {
      'content-type': 'application/json',
      ...((init.headers as Record<string, string> | undefined) ?? {}),
    };
    if (token) headers.authorization = `Bearer ${token}`;

    let response: Response;
    try {
      response = await fetch(`${baseUrl}${path}`, { ...init, headers });
    } catch {
      throw new ApiError(0, 'network_error', 'Could not reach the GiftFlow API.');
    }

    const text = await response.text();
    const body = text ? (JSON.parse(text) as unknown) : null;

    if (!response.ok) {
      const envelope = (body ?? {}) as ErrorEnvelope;
      throw new ApiError(
        response.status,
        envelope.error?.code ?? 'error',
        envelope.error?.message ?? response.statusText,
        envelope.error?.details,
      );
    }
    return body as T;
  }

  return {
    baseUrl,
    getHealth: (signal) => request<HealthResponse>('/api/healthz', { signal }),
    createOrder: (body) =>
      request<Order>('/api/orders', { method: 'POST', body: JSON.stringify(body) }),
    listOrders: (options = {}) => {
      const params = new URLSearchParams();
      if (options.limit) params.set('limit', String(options.limit));
      if (options.cursor) params.set('cursor', options.cursor);
      const query = params.toString();
      return request<Paginated<Order>>(`/api/orders${query ? `?${query}` : ''}`);
    },
    getOrder: (id) => request<Order>(`/api/orders/${encodeURIComponent(id)}`),
    reportIssue: (orderId, body) =>
      request<ReportIssueResult>(`/api/orders/${encodeURIComponent(orderId)}/issues`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    listIssues: (options = {}) => {
      const params = new URLSearchParams();
      if (options.status) params.set('status', options.status);
      if (options.limit) params.set('limit', String(options.limit));
      if (options.cursor) params.set('cursor', options.cursor);
      const query = params.toString();
      return request<Paginated<IssueTicket>>(`/api/ops/issues${query ? `?${query}` : ''}`);
    },
    getAgentRun: (id) => request<AgentRun>(`/api/ops/agent-runs/${encodeURIComponent(id)}`),
    replayRun: (id) =>
      request<ReplayResult>(`/api/ops/agent-runs/${encodeURIComponent(id)}/replay`, {
        method: 'POST',
      }),
    overrideRun: (id, body) =>
      request<OverrideResult>(`/api/ops/agent-runs/${encodeURIComponent(id)}/override`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    getMetrics: () => request<Metrics>('/api/ops/metrics'),
  };
}

export { ApiError };
