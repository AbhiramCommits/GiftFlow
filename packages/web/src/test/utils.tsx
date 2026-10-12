import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { vi } from 'vitest';
import { ApiContext } from '../api/ApiContext';
import type { ApiClient } from '../api/client';
import { AuthContext, type AuthState } from '../auth/AuthContext';

export function makeClient(overrides: Partial<ApiClient> = {}): ApiClient {
  const base = {
    baseUrl: 'http://test.local',
    getHealth: vi.fn().mockResolvedValue({ status: 'ok', version: 'test', uptimeSec: 1 }),
    createOrder: vi.fn(),
    listOrders: vi.fn().mockResolvedValue({ items: [] }),
    getOrder: vi.fn(),
    reportIssue: vi.fn(),
    listIssues: vi.fn().mockResolvedValue({ items: [] }),
    getAgentRun: vi.fn(),
    replayRun: vi.fn(),
    overrideRun: vi.fn(),
    getMetrics: vi.fn(),
  } as unknown as ApiClient;
  return { ...base, ...overrides };
}

export function makeAuth(overrides: Partial<AuthState> = {}): AuthState {
  return {
    user: { email: 'tester@example.com' } as unknown as AuthState['user'],
    role: 'staff',
    loading: false,
    getIdToken: async () => null,
    signIn: async () => undefined,
    signUp: async () => undefined,
    signOut: async () => undefined,
    ...overrides,
  };
}

export interface RenderOptions {
  client?: ApiClient;
  auth?: Partial<AuthState>;
  route?: string;
  path?: string;
}

export function renderWithProviders(ui: ReactElement, options: RenderOptions = {}) {
  const client = options.client ?? makeClient();
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const content = options.path ? (
    <Routes>
      <Route path={options.path} element={ui} />
    </Routes>
  ) : (
    ui
  );

  return render(
    <QueryClientProvider client={queryClient}>
      <ApiContext.Provider value={client}>
        <AuthContext.Provider value={makeAuth(options.auth)}>
          <MemoryRouter initialEntries={[options.route ?? '/']}>{content}</MemoryRouter>
        </AuthContext.Provider>
      </ApiContext.Provider>
    </QueryClientProvider>,
  );
}
