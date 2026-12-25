import { QueryClient } from '@tanstack/react-query';
import { ApiError } from './http';

/**
 * Shared query cache. Data stays fresh for 2 minutes so switching tabs
 * never refetches what is already loaded. Pull-to-refresh and mutations
 * still update the data.
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 2 * 60_000,
      gcTime: 15 * 60_000,
      refetchOnWindowFocus: false,
      refetchOnReconnect: true,
      retry: (failureCount, error) => {
        // Never retry auth/validation/client errors or offline failures.
        if (error instanceof ApiError && error.status >= 400 && error.status < 500) return false;
        if (error instanceof ApiError && (error.code === 'OFFLINE' || error.code === 'TIMEOUT')) return false;
        return failureCount < 1;
      },
    },
    mutations: { retry: false },
  },
});
