import { dateKeyInTimeZone } from '$lib/domain/practice/progress-achievements';
import type { PracticeProgressData } from './practice-community';

type ProgressQuery = { state: { data: unknown } };
// Request control only; no credentials, persisted state or duplicate progress payload.
const attemptedDays = new WeakMap<object, Map<string, { day: string; attempted: boolean; routeRecoveryUsed: boolean }>>();

export function practiceProgressCalendarDay(query: ProgressQuery, now: Date) {
  const data = query.state.data as PracticeProgressData | undefined;
  if (!data || typeof data.today !== 'string' || !/^\d{4}-\d{2}-\d{2}$/u.test(data.today)
    || typeof data.profile?.timeZone !== 'string') return;
  const parsed = new Date(`${data.today}T00:00:00Z`);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== data.today) return;
  try {
    const timeZone = data.profile.timeZone;
    return { timeZone, today: dateKeyInTimeZone(now, timeZone), storedDay: data.today };
  } catch { /* An old/malformed snapshot cannot justify a background request. */ }
}

export function hasPracticeProgressDayAttempt(query: object, timeZone: string, today: string): boolean {
  const state = attemptedDays.get(query)?.get(timeZone);
  return state?.day === today && state.attempted;
}

export function claimPracticeProgressDayAttempt(query: object, timeZone: string, today: string): void {
  let attempts = attemptedDays.get(query);
  if (!attempts) { attempts = new Map(); attemptedDays.set(query, attempts); }
  const previous = attempts.get(timeZone);
  if (previous?.day === today) previous.attempted = true;
  else attempts.set(timeZone, { day: today, attempted: true, routeRecoveryUsed: false });
}

/** One extra attempt only after the last observer actually cancelled that day's read. */
export function recoverCancelledPracticeProgressDayAttempt(query: object, timeZone: string, today: string): boolean {
  const state = attemptedDays.get(query)?.get(timeZone);
  if (state?.day !== today || !state.attempted || state.routeRecoveryUsed) return false;
  state.routeRecoveryUsed = true; state.attempted = false;
  return true;
}

export function releasePracticeProgressDayAttempt(query: object): void { attemptedDays.delete(query); }

/** A failed background refresh must not become another automatic GET on each route remount. */
export function shouldRefetchPracticeProgressOnMount(query: ProgressQuery): boolean {
  const day = practiceProgressCalendarDay(query, new Date());
  return !day || day.storedDay >= day.today || !hasPracticeProgressDayAttempt(query, day.timeZone, day.today);
}
