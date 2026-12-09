import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { onlineManager, QueryClient, QueryObserver } from '@tanstack/svelte-query';
import { dateKeyInTimeZone } from '$lib/domain/practice/progress-achievements';
import { PRACTICE_PROGRESS_QUERY_POLICY, type PracticeProgressData } from '$lib/browser/practice-community';
import { startPracticeProgressDayRefresh } from '$lib/browser/practice-progress-day-refresh';
import { invalidatePracticeProgress, serverStateKeys } from '$lib/browser/server-state';

const snapshot = (today: string, timeZone = 'Asia/Ho_Chi_Minh'): PracticeProgressData => ({
  today, profile: { timeZone, leaderboardOptIn: false, presenceOptIn: false, selectedBadge: null },
  heatmap: [], streaks: { current: 7, longest: 7 }, badges: [],
  totals: { acceptedCount: 108, acceptedDurationSeconds: 60, sessions: 1 }, breakdown: [],
});
function deferred<T>() {
  let resolve!: (value: T) => void, reject!: (reason: Error) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

describe('principal-scoped progress day freshness', () => {
  let client: QueryClient, owner: string | null, online: boolean, visible: boolean;
  let documentEvents: EventTarget & { hidden: boolean; visibilityState: string };
  let windowEvents: EventTarget;
  let lifecycle: ReturnType<typeof startPracticeProgressDayRefresh>;
  let subscriptions: Array<() => void>;
  const key = (id = owner!) => serverStateKeys.practiceCommunity.progress(id);
  const settle = () => vi.advanceTimersByTimeAsync(0);
  const current = (timeZone = 'Asia/Ho_Chi_Minh') => snapshot(dateKeyInTimeZone(new Date(), timeZone), timeZone);
  function observe(data: PracticeProgressData | undefined,
    fetcher: (context: { signal: AbortSignal }) => Promise<PracticeProgressData> = vi.fn(async () => current()),
    id = owner!, updatedAt = Date.now()) {
    if (data) client.setQueryData(key(id), data, { updatedAt });
    const observer = new QueryObserver(client, {
      ...PRACTICE_PROGRESS_QUERY_POLICY, gcTime: Infinity, queryKey: key(id), queryFn: fetcher,
    });
    const unsubscribe = observer.subscribe(() => {});
    subscriptions.push(unsubscribe);
    return { observer, unsubscribe, fetcher };
  }
  beforeEach(() => {
    vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-03T16:59:59Z'));
    onlineManager.setOnline(true);
    owner = 'user-a'; online = true; visible = true; subscriptions = [];
    documentEvents = Object.assign(new EventTarget(), { hidden: false, visibilityState: 'visible' });
    windowEvents = new EventTarget();
    vi.stubGlobal('document', documentEvents); vi.stubGlobal('window', windowEvents);
    client = new QueryClient({ defaultOptions: { queries: { ...PRACTICE_PROGRESS_QUERY_POLICY, gcTime: Infinity } } });
    client.mount();
    lifecycle = startPracticeProgressDayRefresh(client, () => ({ authenticated: Boolean(owner), user: owner ? { id: owner } : null }), {
      online: () => online, visible: () => visible,
    });
  });
  afterEach(() => {
    lifecycle.dispose(); subscriptions.forEach(stop => stop()); client.clear(); client.unmount(); onlineManager.setOnline(true);
    vi.useRealTimers(); vi.unstubAllGlobals();
  });

  it('keeps the existing key and 48-hour policy, with zero extra reads on the same profile day', async () => {
    const { fetcher } = observe(current());
    await settle();
    lifecycle.refresh(); lifecycle.refresh(); windowEvents.dispatchEvent(new Event('focus'));
    await settle();
    expect(fetcher).not.toHaveBeenCalled();
    expect(PRACTICE_PROGRESS_QUERY_POLICY.staleTime).toBe(48 * 60 * 60_000);
    expect(key()).toEqual(['practice-community', 'progress', 'user-a']);
    expect(vi.getTimerCount()).toBe(1);
  });

  it('refreshes once after midnight even when dataUpdatedAt is recent and all three views observe the same key', async () => {
    const old = current(), fetcher = vi.fn(async () => current());
    observe(old, fetcher); observe(undefined, fetcher); observe(undefined, fetcher);
    await settle();
    await vi.advanceTimersByTimeAsync(1100);
    lifecycle.refresh(); lifecycle.refresh();
    await settle();
    expect(fetcher).toHaveBeenCalledOnce();
    expect(client.getQueryData<PracticeProgressData>(key())?.today).toBe('2026-12-04');
  });

  it('does not fetch an inactive cached dashboard just to refresh a widget', async () => {
    client.setQueryData(key(), snapshot('2026-12-02'));
    const read = vi.spyOn(client, 'refetchQueries');
    await settle();
    await vi.advanceTimersByTimeAsync(1100);
    lifecycle.refresh(); await settle();
    expect(read).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([
    { ...snapshot('2026-12-02'), today: undefined },
    snapshot('2026-99-42'), snapshot('2026-02-30'),
    snapshot('2026-12-02', 'Not/A_Timezone'),
    { ...snapshot('2026-12-02'), profile: undefined },
    snapshot('2026-12-04'),
  ])('retains malformed, missing-day and future-day snapshots without inventing a background read (%j)', async data => {
    const { fetcher } = observe(data as PracticeProgressData);
    await settle(); lifecycle.refresh(); await settle();
    expect(fetcher).not.toHaveBeenCalled();
    expect(client.getQueryData(key())).toEqual(data);
  });

  it('leaves an expired payload intact offline and spends no budget until online recovery', async () => {
    online = false;
    const old = snapshot('2026-12-02'), { fetcher } = observe(old);
    await settle(); await vi.advanceTimersByTimeAsync(1100);
    lifecycle.refresh(); await settle();
    expect(fetcher).not.toHaveBeenCalled();
    expect(client.getQueryData(key())).toEqual(old);
    online = true; lifecycle.refresh(); lifecycle.refresh(); await settle();
    expect(fetcher).toHaveBeenCalledOnce();
    expect(client.getQueryData<PracticeProgressData>(key())?.today).toBe('2026-12-04');
  });

  it('waits for foreground recovery instead of requesting a hidden dashboard', async () => {
    visible = false; documentEvents.hidden = true; documentEvents.visibilityState = 'hidden';
    const { fetcher } = observe(current()); await settle();
    await vi.advanceTimersByTimeAsync(1100);
    expect(fetcher).not.toHaveBeenCalled();
    visible = true; documentEvents.hidden = false; documentEvents.visibilityState = 'visible';
    documentEvents.dispatchEvent(new Event('visibilitychange')); lifecycle.refresh(); await settle();
    expect(fetcher).toHaveBeenCalledOnce();
  });

  it('does not loop when a successful backend response still carries yesterday', async () => {
    const old = snapshot('2026-12-02'), fetcher = vi.fn(async () => old);
    observe(old, fetcher); await settle();
    for (let index = 0; index < 4; index++) {
      lifecycle.refresh(); windowEvents.dispatchEvent(new Event('focus')); await settle();
    }
    expect(fetcher).toHaveBeenCalledOnce();
    expect(client.getQueryData(key())).toEqual(old);
  });

  it('retains the error snapshot, stops automatic remount retries, and still permits explicit refresh', async () => {
    const old = snapshot('2026-12-02'), failure = new Error('temporary server failure');
    const fetcher = vi.fn().mockRejectedValueOnce(failure).mockImplementation(async () => current());
    const first = observe(old, fetcher); await settle();
    expect(client.getQueryState(key())?.error).toBe(failure);
    expect(client.getQueryData(key())).toEqual(old);
    first.unsubscribe(); observe(undefined, fetcher);
    lifecycle.refresh(); lifecycle.refresh(); await settle();
    expect(fetcher).toHaveBeenCalledOnce();
    await client.refetchQueries({ queryKey: key(), exact: true }); await settle();
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(client.getQueryData<PracticeProgressData>(key())?.today).toBe('2026-12-03');
  });

  it('preserves a meaningful mutation invalidation after a failed automatic attempt', async () => {
    const fetcher = vi.fn().mockRejectedValueOnce(new Error('temporary')).mockImplementation(async () => current());
    observe(snapshot('2026-12-02'), fetcher); await settle();
    await invalidatePracticeProgress(client, owner!); await settle();
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('refreshes after a confirmed mutation while inactive even when an earlier error already invalidated the query', async () => {
    const fetcher = vi.fn().mockRejectedValueOnce(new Error('temporary')).mockImplementation(async () => current());
    const first = observe(snapshot('2026-12-02'), fetcher); await settle();
    first.unsubscribe();
    expect(client.getQueryState(key())?.isInvalidated).toBe(true);
    await invalidatePracticeProgress(client, owner!); await settle();
    expect(fetcher).toHaveBeenCalledOnce();
    observe(undefined, fetcher); await settle();
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(client.getQueryData<PracticeProgressData>(key())?.today).toBe('2026-12-03');
  });

  it('deduplicates the normal mount fetch before considering an extra day refresh', async () => {
    const response = deferred<PracticeProgressData>(), fetcher = vi.fn(() => response.promise);
    observe(snapshot('2026-12-02'), fetcher, owner!, Date.now() - 49 * 60 * 60_000);
    await settle();
    expect(fetcher).toHaveBeenCalledOnce();
    response.resolve(snapshot('2026-12-02')); await settle();
    lifecycle.refresh(); await settle();
    expect(fetcher).toHaveBeenCalledOnce();
  });

  it('attaches to a child query already fetching before the root mounts, without retrying an old same-day response', async () => {
    lifecycle.dispose();
    const response = deferred<PracticeProgressData>(), fetcher = vi.fn(() => response.promise);
    observe(snapshot('2026-12-02'), fetcher, owner!, Date.now() - 49 * 60 * 60_000);
    lifecycle = startPracticeProgressDayRefresh(client, () => ({ authenticated: true, user: { id: owner! } }), {
      online: () => online, visible: () => visible,
    });
    await settle(); expect(fetcher).toHaveBeenCalledOnce();
    response.resolve(snapshot('2026-12-02')); await settle();
    lifecycle.refresh(); await settle();
    expect(fetcher).toHaveBeenCalledOnce();
  });

  it('does not spend the day attempt on a real paused offline Query and reuses its online continuation', async () => {
    online = false; onlineManager.setOnline(false);
    const old = snapshot('2026-12-02'), fetcher = vi.fn(async () => old);
    observe(old, fetcher); await settle();
    await client.refetchQueries({ queryKey: key(), exact: true }); await settle();
    expect(client.getQueryState(key())?.fetchStatus).toBe('paused');
    expect(fetcher).not.toHaveBeenCalled();
    online = true; onlineManager.setOnline(true); lifecycle.refresh(); await settle();
    expect(fetcher).toHaveBeenCalledOnce();
    lifecycle.refresh(); await settle(); expect(fetcher).toHaveBeenCalledOnce();
    expect(client.getQueryData(key())).toEqual(old);
  });

  it('never aborts a read begun yesterday, and follows its stale completion once on the new day', async () => {
    const response = deferred<PracticeProgressData>();
    let signal: AbortSignal | undefined;
    const fetcher = vi.fn().mockImplementationOnce((context: { signal: AbortSignal }) => { signal = context.signal; return response.promise; })
      .mockImplementation(async () => current());
    observe(current(), fetcher); await settle();
    const existing = client.refetchQueries({ queryKey: key(), exact: true });
    await vi.advanceTimersByTimeAsync(1100);
    expect(fetcher).toHaveBeenCalledOnce(); expect(signal?.aborted).toBe(false);
    response.resolve(snapshot('2026-12-03')); await existing; await settle();
    expect(signal?.aborted).toBe(false);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(client.getQueryData<PracticeProgressData>(key())?.today).toBe('2026-12-04');
  });

  it('recovers once when the last observer cancels the day read, including remount before cancellation settles', async () => {
    const response = deferred<PracticeProgressData>();
    let signal: AbortSignal | undefined;
    const fetcher = vi.fn().mockImplementationOnce((context: { signal: AbortSignal }) => { signal = context.signal; return response.promise; })
      .mockImplementation(async () => current());
    const first = observe(snapshot('2026-12-02'), fetcher); await settle();
    expect(fetcher).toHaveBeenCalledOnce();
    first.unsubscribe();
    expect(signal?.aborted).toBe(true);
    observe(undefined, fetcher); lifecycle.refresh(); await settle();
    expect(fetcher).toHaveBeenCalledTimes(2);
    response.resolve(snapshot('2026-12-02')); await settle();
    expect(client.getQueryData<PracticeProgressData>(key())?.today).toBe('2026-12-03');
  });

  it('caps route-cancellation recovery at two automatic reads for the same profile day', async () => {
    const firstResponse = deferred<PracticeProgressData>(), secondResponse = deferred<PracticeProgressData>();
    const signals: AbortSignal[] = [];
    const fetcher = vi.fn((context: { signal: AbortSignal }) => {
      signals.push(context.signal);
      return signals.length === 1 ? firstResponse.promise : secondResponse.promise;
    });
    const first = observe(snapshot('2026-12-02'), fetcher); await settle();
    first.unsubscribe(); await settle();
    const second = observe(undefined, fetcher); await settle();
    expect(fetcher).toHaveBeenCalledTimes(2);
    second.unsubscribe(); await settle();
    observe(undefined, fetcher); lifecycle.refresh(); windowEvents.dispatchEvent(new Event('focus')); await settle();
    expect(signals.every(signal => signal.aborted)).toBe(true);
    expect(fetcher).toHaveBeenCalledTimes(2);
    firstResponse.resolve(snapshot('2026-12-02')); secondResponse.resolve(snapshot('2026-12-02')); await settle();
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('keeps cancellation recovery pending offline and sends its one additional read only after online recovery', async () => {
    const response = deferred<PracticeProgressData>();
    const fetcher = vi.fn().mockImplementationOnce((context: { signal: AbortSignal }) => { void context.signal; return response.promise; })
      .mockImplementation(async () => current());
    const first = observe(snapshot('2026-12-02'), fetcher); await settle();
    first.unsubscribe(); online = false; await settle();
    observe(undefined, fetcher); lifecycle.refresh(); await settle();
    expect(fetcher).toHaveBeenCalledOnce();
    online = true; lifecycle.refresh(); await settle();
    expect(fetcher).toHaveBeenCalledTimes(2);
    response.resolve(snapshot('2026-12-02')); await settle();
    expect(client.getQueryData<PracticeProgressData>(key())?.today).toBe('2026-12-03');
  });

  it('does not classify explicit cancellation with a mounted observer as route recovery', async () => {
    const response = deferred<PracticeProgressData>();
    const fetcher = vi.fn((context: { signal: AbortSignal }) => { void context.signal; return response.promise; });
    const first = observe(snapshot('2026-12-02'), fetcher); await settle();
    await client.cancelQueries({ queryKey: key(), exact: true });
    first.unsubscribe(); observe(undefined, fetcher); lifecycle.refresh(); await settle();
    expect(fetcher).toHaveBeenCalledOnce();
    response.resolve(snapshot('2026-12-02')); await settle();
  });

  it('does not release a new manual read budget when an older route cancellation settles late', async () => {
    const response = deferred<PracticeProgressData>();
    const old = snapshot('2026-12-02');
    const fetcher = vi.fn().mockImplementationOnce((context: { signal: AbortSignal }) => { void context.signal; return response.promise; })
      .mockResolvedValue(old);
    const first = observe(old, fetcher); await settle();
    first.unsubscribe(); observe(undefined, fetcher);
    await client.refetchQueries({ queryKey: key(), exact: true }); await settle();
    lifecycle.refresh(); await settle();
    expect(fetcher).toHaveBeenCalledTimes(2);
    response.resolve(old); await settle(); expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('ignores a route-cancellation receipt after its principal and cached query have been replaced', async () => {
    const response = deferred<PracticeProgressData>();
    const fetcher = vi.fn((context: { signal: AbortSignal }) => { void context.signal; return response.promise; });
    const first = observe(snapshot('2026-12-02'), fetcher); await settle();
    first.unsubscribe();
    owner = 'user-b'; client.removeQueries({ queryKey: key('user-a'), exact: true }); lifecycle.refresh();
    const second = observe(current()); await settle();
    response.resolve(snapshot('2026-12-02')); await settle();
    expect(second.fetcher).not.toHaveBeenCalled();
    expect(client.getQueryData(key('user-a'))).toBeUndefined();
    expect(client.getQueryData(key('user-b'))).toEqual(current());
  });

  it('uses the profile timezone and restarts its day watcher when that timezone changes', async () => {
    vi.setSystemTime(new Date('2026-12-03T17:00:00Z'));
    const fetcher = vi.fn(async () => current('UTC'));
    observe(snapshot('2026-12-03', 'America/New_York'), fetcher); await settle();
    expect(fetcher).not.toHaveBeenCalled();
    client.setQueryData(key(), snapshot('2026-12-03', 'UTC')); await settle();
    await vi.advanceTimersByTimeAsync(7 * 60 * 60_000 + 100);
    expect(fetcher).toHaveBeenCalledOnce();
    expect(client.getQueryData<PracticeProgressData>(key())?.today).toBe('2026-12-04');
    expect(vi.getTimerCount()).toBe(1);
  });

  it.each([
    ['2026-03-08T05:00:00Z', '2026-03-08', 23],
    ['2026-11-01T04:00:00Z', '2026-11-01', 25],
  ] as const)('refreshes at the actual New York day boundary from %s on %s (%i hours)', async (instant, day, hours) => {
    vi.setSystemTime(new Date(instant));
    const fetcher = vi.fn(async () => current('America/New_York'));
    observe(snapshot(day, 'America/New_York'), fetcher); await settle();
    await vi.advanceTimersByTimeAsync(hours * 60 * 60_000 - 1);
    expect(fetcher).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(101);
    expect(fetcher).toHaveBeenCalledOnce();
    expect(client.getQueryData<PracticeProgressData>(key())?.today).not.toBe(day);
  });

  it('does not refresh another principal or consume its budget when a removed query finishes late', async () => {
    const late = deferred<PracticeProgressData>(), aRead = vi.fn(() => late.promise);
    const a = observe(snapshot('2026-12-02'), aRead); await settle();
    const oldQuery = client.getQueryCache().find({ queryKey: key('user-a'), exact: true })!;
    owner = 'user-b'; lifecycle.refresh(); a.unsubscribe();
    client.removeQueries({ queryKey: key('user-a'), exact: true });
    const b = observe(current(), vi.fn(async () => current()), 'user-b'); await settle();
    oldQuery.setData(snapshot('2026-12-02')); late.resolve(snapshot('2026-12-02')); await settle();
    expect(b.fetcher).not.toHaveBeenCalled();
    expect(client.getQueryData(key('user-b'))).toEqual(current());
    owner = 'user-a'; lifecycle.refresh();
    const aAgain = observe(snapshot('2026-12-02')); await settle();
    expect(aAgain.fetcher).toHaveBeenCalledOnce();
    expect(client.getQueryData(key('user-b'))).toEqual(current());
  });

  it('cleans the watcher/subscription and ignores queued work and foreground callbacks after disposal', async () => {
    const { fetcher } = observe(current()); await settle();
    expect(vi.getTimerCount()).toBe(1);
    lifecycle.dispose();
    expect(vi.getTimerCount()).toBe(0);
    vi.setSystemTime(new Date('2026-12-05T05:00:00Z'));
    windowEvents.dispatchEvent(new Event('focus')); documentEvents.dispatchEvent(new Event('visibilitychange'));
    client.setQueryData(key(), snapshot('2026-12-02')); lifecycle.refresh(); await settle();
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('does not start a queued request when root unmounts before its microtask', async () => {
    const { fetcher } = observe(snapshot('2026-12-02'));
    lifecycle.dispose(); await settle();
    expect(fetcher).not.toHaveBeenCalled(); expect(vi.getTimerCount()).toBe(0);
  });
});
