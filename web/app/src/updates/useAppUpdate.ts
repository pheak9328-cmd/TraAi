import { useQuery } from '@tanstack/react-query';
import { fetchActiveUpdate } from './api';
import type { AppUpdate } from './types';

export const APP_UPDATE_QUERY_KEY = ['app', 'admin-update'] as const;

/**
 * Quietly checks whether Admin has published an active update.
 * Never opens a dialog automatically — callers render a subtle button
 * that opens <UpdateModal /> only when the user clicks it.
 */
export function useAppUpdate(): AppUpdate | null {
  const query = useQuery({
    queryKey: APP_UPDATE_QUERY_KEY,
    queryFn: () => fetchActiveUpdate('web'),
    staleTime: 2 * 60_000,
    gcTime: 10 * 60_000,
    refetchInterval: 5 * 60_000,
    refetchOnWindowFocus: true,
    retry: 1,
  });
  return query.data ?? null;
}
