import type { StorageLike } from './storage-contract';

export const DHARMA_JOURNEY_VISITED_KEY = 'tt_dharma_journey_visited_v1';
const DHARMA_JOURNEY_PROGRESS_MARKER = 'tt_dharma_journey_v1:';

export interface DharmaJourneyIntroEligibility {
  isNative: boolean;
  isWebdriver: boolean;
  allowInWebdriver?: boolean;
  startupReady: boolean;
  home: boolean;
  blockedByUpdateOrNotification: boolean;
  appDialogOpen: boolean;
  dismissedInSession: boolean;
  visited: boolean;
}

export function hasVisitedDharmaJourney(storage: StorageLike | null | undefined): boolean {
  if (!storage) return false;
  try {
    if (storage.getItem(DHARMA_JOURNEY_VISITED_KEY) === '1') return true;
    const total = typeof storage.length === 'number' ? storage.length : 0;
    if (typeof storage.key === 'function') {
      for (let i = 0; i < total; i += 1) {
        const key = storage.key(i);
        if (key && key.includes(DHARMA_JOURNEY_PROGRESS_MARKER)) return true;
      }
    }
  } catch {
    return false;
  }
  return false;
}

export function markDharmaJourneyVisited(storage: StorageLike | null | undefined): void {
  if (!storage) return;
  try {
    storage.setItem(DHARMA_JOURNEY_VISITED_KEY, '1');
  } catch {
    // Ignore restricted storage environments; reader remains usable.
  }
}

export function shouldPresentDharmaJourneyIntro(state: DharmaJourneyIntroEligibility): boolean {
  if (!state.isNative) return false;
  if (state.isWebdriver && !state.allowInWebdriver) return false;
  if (!state.startupReady || !state.home) return false;
  if (state.blockedByUpdateOrNotification || state.appDialogOpen) return false;
  if (state.dismissedInSession || state.visited) return false;
  return true;
}
