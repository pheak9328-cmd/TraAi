import type { AdminUpdatesResponse, AppUpdate, PublishUpdateInput, UpdatePlatform } from './types';

const API_ENDPOINT = '/api/update';

async function parseJson<T>(response: Response): Promise<T> {
  const data = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || `Request failed (${response.status})`);
  }
  return data;
}

/** Public endpoint: returns the currently active admin-published update, or null if none. */
export async function fetchActiveUpdate(platform: UpdatePlatform = 'web'): Promise<AppUpdate | null> {
  try {
    const response = await fetch(`${API_ENDPOINT}?platform=${encodeURIComponent(platform)}`, {
      cache: 'no-store',
    });
    if (!response.ok) return null;
    const data = (await response.json()) as { update?: AppUpdate | null };
    return data.update ?? null;
  } catch {
    return null;
  }
}

/** Verifies the admin password on the server without exposing secrets to the browser. */
export async function verifyAdminPassword(password: string): Promise<boolean> {
  const response = await fetch(API_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-admin-password': password,
    },
    body: JSON.stringify({ action: 'verify' }),
  });
  await parseJson<{ ok: boolean }>(response);
  return true;
}

/** Fetches the active update and recent history for the Admin Dashboard. */
export async function fetchAdminUpdates(password: string): Promise<AdminUpdatesResponse> {
  const response = await fetch(`${API_ENDPOINT}?all=1`, {
    cache: 'no-store',
    headers: { 'x-admin-password': password },
  });
  return parseJson<AdminUpdatesResponse>(response);
}

/** Publishes a new admin update (replaces any previously active update for that platform). */
export async function publishAdminUpdate(password: string, input: PublishUpdateInput): Promise<AppUpdate> {
  const response = await fetch(API_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-admin-password': password,
    },
    body: JSON.stringify(input),
  });
  const data = await parseJson<{ ok: boolean; update: AppUpdate }>(response);
  return data.update;
}

/** Deletes either a specific update by ID or all active updates so users no longer see any notice. */
export async function deleteAdminUpdate(password: string, id?: string): Promise<void> {
  const query = id ? `?id=${encodeURIComponent(id)}` : '';
  const response = await fetch(`${API_ENDPOINT}${query}`, {
    method: 'DELETE',
    headers: { 'x-admin-password': password },
  });
  await parseJson<{ ok: boolean }>(response);
}
