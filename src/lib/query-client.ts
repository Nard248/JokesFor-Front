import { QueryClient } from '@tanstack/react-query'

/**
 * A request our client aborted after API_TIMEOUT_MS (axios ECONNABORTED /
 * ETIMEDOUT). Retrying it only doubles the wait: the reader stared at a
 * skeleton for ~31 s before the error and its Try again appeared (PERF-004).
 */
export function isTimeoutError(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code
  return code === 'ECONNABORTED' || code === 'ETIMEDOUT'
}

/** One automatic retry, except after a timeout (the user gets Try again). */
export function retryOnceUnlessTimeout(failureCount: number, error: unknown): boolean {
  return !isTimeoutError(error) && failureCount < 1
}

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60 * 5, // 5 minutes
      retry: retryOnceUnlessTimeout,
      refetchOnWindowFocus: false,
    },
    mutations: {
      retry: 0,
    },
  },
})
