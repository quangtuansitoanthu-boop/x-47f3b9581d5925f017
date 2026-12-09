import { CancelledError, type QueryClient } from '@tanstack/svelte-query';
import { dateKeyInTimeZone } from '$lib/domain/practice/progress-achievements';
import { watchCalendarDay } from './calendar-day-rollover';
import type { PracticeProgressData } from './practice-community';
import { serverStateKeys } from './server-state';
import { claimPracticeProgressDayAttempt, hasPracticeProgressDayAttempt, practiceProgressCalendarDay, recoverCancelledPracticeProgressDayAttempt, releasePracticeProgressDayAttempt } from './practice-progress-day-policy';

function profileCalendar(timeZone: string, now: () => Date) {
  const formatter = new Intl.DateTimeFormat('en-GB', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
  const dayAt = (instant: Date) => {
    const parts = formatter.formatToParts(instant);
    const part = (type: Intl.DateTimeFormatPartTypes) => parts.find(entry => entry.type === type)?.value;
    return `${part('year')}-${part('month')}-${part('day')}`;
  };
  const clockAt = (instant: Date) => {
    const parts = formatter.formatToParts(instant);
    const part = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find(entry => entry.type === type)?.value);
    return new Date(part('year'), part('month') - 1, part('day'), part('hour'), part('minute'), part('second'), instant.getMilliseconds());
  };
  let boundary = 0, boundaryDay = '';
  return {
    clock: () => clockAt(now()),
    delay: () => {
      const instant = now(), today = dayAt(instant);
      if (boundary <= instant.getTime() || boundaryDay !== today) {
        let lower = instant.getTime(), upper = lower + 36 * 60 * 60_000;
        // Find the actual day boundary, including 23/25-hour DST days. This is not polling.
        while (upper - lower > 1) {
          const middle = Math.floor((lower + upper) / 2);
          if (dayAt(new Date(middle)) === today) lower = middle;
          else upper = middle;
        }
        boundary = upper; boundaryDay = today;
      }
      return Math.max(1, boundary - instant.getTime() + 100);
    },
  };
}

/** Root-owned day freshness; existing queries still own transport, errors, cancellation and data. */
export function startPracticeProgressDayRefresh(queryClient: QueryClient,
  getSession: () => { authenticated: boolean; user: { id: string } | null },
  options: { now?: () => Date; online?: () => boolean; visible?: () => boolean } = {},
) {
  const now = options.now ?? (() => new Date());
  const online = options.online ?? (() => navigator.onLine !== false);
  const visible = options.visible ?? (() => document.visibilityState !== 'hidden');
  const cache = queryClient.getQueryCache();
  const started = new WeakMap<object, Date>();
  const routeCancellations = new WeakMap<object, { removed: boolean }>();
  let disposed = false, queued = false, watched = '';
  let stopDay: (() => void) | undefined;
  const principal = () => { const session = getSession(); return session.authenticated ? session.user?.id ?? null : null; };
  function refresh() {
    if (disposed || queued) return;
    queued = true;
    void Promise.resolve().then(() => { queued = false; if (!disposed) check(); });
  }
  function check() {
    const owner = principal();
    const query = owner ? cache.find<PracticeProgressData>({ queryKey: serverStateKeys.practiceCommunity.progress(owner), exact: true }) : undefined;
    const day = query && practiceProgressCalendarDay(query, now());
    const signature = query?.isActive() && day ? JSON.stringify([owner, day.timeZone]) : '';
    if (signature !== watched) {
      stopDay?.(); stopDay = undefined; watched = signature;
      if (day && signature) {
        const calendar = profileCalendar(day.timeZone, now);
        stopDay = watchCalendarDay(refresh, calendar.clock, calendar.delay);
      }
    }
    if (!query || !day || !query.isActive() || !visible() || !online() || day.storedDay >= day.today
      || query.state.fetchStatus !== 'idle' || hasPracticeProgressDayAttempt(query, day.timeZone, day.today)) return;
    claimPracticeProgressDayAttempt(query, day.timeZone, day.today);
    // Do not invalidate/cancel an existing read or replace its error/offline snapshot.
    void queryClient.refetchQueries({ queryKey: query.queryKey, exact: true, type: 'active' }, { cancelRefetch: false });
  }
  const unsubscribe = cache.subscribe(event => {
    const query = event.query, key = query.queryKey;
    if (key.length !== 3 || key[0] !== 'practice-community' || key[1] !== 'progress' || key[2] !== principal()
      || cache.get(query.queryHash) !== query) return;
    if (event.type === 'updated') {
      const action = event.action;
      if ((action.type === 'fetch' || action.type === 'continue') && query.state.fetchStatus === 'fetching') {
        started.set(query, now());
        const day = practiceProgressCalendarDay(query, now());
        if (day && online() && day.storedDay < day.today) claimPracticeProgressDayAttempt(query, day.timeZone, day.today);
      } else if ((action.type === 'success' && !action.manual) || action.type === 'error') {
        const start = started.get(query), day = practiceProgressCalendarDay(query, now());
        // A read that started yesterday may finish today: allow one follow-up, without aborting it.
        if (start && day && dateKeyInTimeZone(start, day.timeZone) === day.today) claimPracticeProgressDayAttempt(query, day.timeZone, day.today);
        started.delete(query);
      } else if (action.type === 'invalidate') {
        // Explicit owning mutations keep their existing invalidation/refetch contract.
        releasePracticeProgressDayAttempt(query);
      } else if (action.type === 'setState' && action.state.fetchStatus === 'idle'
        && query.getObserversCount() === 0 && started.has(query)) {
        const promise = query.promise, start = started.get(query), owner = principal();
        const day = practiceProgressCalendarDay(query, now());
        if (promise && day && day.storedDay < day.today) {
          const candidate = { removed: false };
          routeCancellations.set(query, candidate);
          // Public rollback + last-observer event + CancelledError distinguish route removal
          // from an explicit cancel, an access failure, or a backend/network error.
          void promise.catch(error => {
            if (routeCancellations.get(query) !== candidate) return;
            routeCancellations.delete(query);
            if (started.get(query) !== start) return;
            started.delete(query);
            if (disposed || !candidate.removed || !(error instanceof CancelledError) || !error.revert || error.silent
              || principal() !== owner || cache.get(query.queryHash) !== query) return;
            const current = practiceProgressCalendarDay(query, now());
            if (current?.timeZone === day.timeZone && current.today === day.today
              && recoverCancelledPracticeProgressDayAttempt(query, day.timeZone, day.today)) refresh();
          });
        }
      }
    } else if (event.type === 'observerRemoved' && query.getObserversCount() === 0) {
      const cancellation = routeCancellations.get(query);
      if (cancellation) cancellation.removed = true;
    }
    refresh();
  });
  const initialOwner = principal();
  const initialQuery = initialOwner ? cache.find({ queryKey: serverStateKeys.practiceCommunity.progress(initialOwner), exact: true }) : undefined;
  // Child observers may already be reading before the root onMount attaches this owner.
  if (initialQuery?.state.fetchStatus === 'fetching') started.set(initialQuery, now());
  refresh();
  return { refresh, dispose() { disposed = true; stopDay?.(); unsubscribe(); } };
}
