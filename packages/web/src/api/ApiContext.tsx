import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { createApiClient, type ApiClient } from './client';
import { getFirebaseAuth } from '../auth/firebase';

export const ApiContext = createContext<ApiClient | null>(null);

export function ApiProvider({
  client,
  children,
}: {
  client?: ApiClient;
  children: ReactNode;
}): JSX.Element {
  const value = useMemo<ApiClient>(
    () =>
      client ??
      createApiClient(async () => {
        const auth = getFirebaseAuth();
        return auth.currentUser ? auth.currentUser.getIdToken() : null;
      }),
    [client],
  );
  return <ApiContext.Provider value={value}>{children}</ApiContext.Provider>;
}

export function useApi(): ApiClient {
  const context = useContext(ApiContext);
  if (!context) throw new Error('useApi must be used within an ApiProvider');
  return context;
}
