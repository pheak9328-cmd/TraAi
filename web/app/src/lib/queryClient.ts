import { QueryClient } from '@tanstack/react-query';

/** The app's one query client; modules outside React read cached results from it. */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * 60_000,
      // Keep cached pages around for half an hour so Back and tab switches
      // repaint from memory instantly instead of refetching (default gc is 5m).
      gcTime: 30 * 60_000,
      retry: 2,
      refetchOnWindowFocus: false,
    },
  },
});
