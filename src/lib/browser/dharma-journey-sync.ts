import type { JourneyProgressSnapshot } from '$lib/domain/dharma-journey/progress';
import { fetchWithSessionRefresh, requireBrowserCsrf } from './session-csrf';

const PROGRESS_ENDPOINT = '/api/dharma-journey/progress';

export async function pullDharmaJourneyProgress(signal?: AbortSignal): Promise<JourneyProgressSnapshot | null> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;
  try {
    const response = await fetchWithSessionRefresh(PROGRESS_ENDPOINT, {
      method: 'GET',
      signal,
    });
    if (!response.ok) return null;
    const data = await response.json() as Partial<JourneyProgressSnapshot>;
    if (!data || typeof data !== 'object') return null;
    return {
      place: typeof data.place === 'string' ? data.place : null,
      started: Boolean(data.started),
      reached: Array.isArray(data.reached) ? data.reached.filter((x): x is string => typeof x === 'string') : [],
      openedDays: Array.isArray(data.openedDays) ? data.openedDays.filter((x): x is string => typeof x === 'string') : [],
      completedAt: data.completedAt && typeof data.completedAt === 'object' ? data.completedAt : {},
    };
  } catch {
    return null;
  }
}

export async function pushDharmaJourneyProgress(
  snapshot: JourneyProgressSnapshot,
): Promise<JourneyProgressSnapshot | null> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;
  try {
    const csrfToken = await requireBrowserCsrf();
    const response = await fetchWithSessionRefresh(PROGRESS_ENDPOINT, {
      method: 'PUT',
      headers: {
        'content-type': 'application/json',
        'x-csrf-token': csrfToken,
      },
      body: JSON.stringify(snapshot),
    });
    if (!response.ok) return null;
    const data = await response.json() as Partial<JourneyProgressSnapshot>;
    if (!data || typeof data !== 'object') return null;
    return {
      place: typeof data.place === 'string' ? data.place : null,
      started: Boolean(data.started),
      reached: Array.isArray(data.reached) ? data.reached.filter((x): x is string => typeof x === 'string') : [],
      openedDays: Array.isArray(data.openedDays) ? data.openedDays.filter((x): x is string => typeof x === 'string') : [],
      completedAt: data.completedAt && typeof data.completedAt === 'object' ? data.completedAt : {},
    };
  } catch {
    return null;
  }
}
