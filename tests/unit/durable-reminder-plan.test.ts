import { beforeEach, describe, expect, it, vi } from 'vitest';
const session = vi.hoisted(() => ({ id: 'alice' as string | null }));
vi.mock('$app/environment', () => ({ browser: true }));
vi.mock('$lib/stores/session.svelte', () => ({
  getBrowserSessionSnapshot: () => ({ authenticated: session.id !== null, user: session.id ? { id: session.id } : null }),
  SESSION_CHANGE_EVENT: 'quangtu:session-changed',
}));
vi.mock('$lib/utils/haptics', () => ({ triggerHaptic: vi.fn() }));
vi.mock('$lib/browser/personal-lunar-events', () => ({ loadPersonalLunarEvents: vi.fn(() => []), isPersonalEventsNotificationEnabled: vi.fn(() => true), getPersonalEventsForDate: () => [] }));
vi.mock('$lib/components/lunar/lunar-events', async importOriginal => {
  const actual = await importOriginal<typeof import('$lib/components/lunar/lunar-events')>();
  return { ...actual, getLunarEventForLunarDay: vi.fn(actual.getLunarEventForLunarDay) };
});
import { buildDurableReminderPlan, DEFAULT_PRACTICE_REMINDER_SETTINGS } from '$lib/browser/practice-reminder-service';
import { getLunarEventForLunarDay } from '$lib/components/lunar/lunar-events';
import { loadPersonalLunarEvents, isPersonalEventsNotificationEnabled } from '$lib/browser/personal-lunar-events';

beforeEach(() => {
  vi.clearAllMocks();
  session.id = 'alice';
  vi.mocked(loadPersonalLunarEvents).mockReturnValue([]);
  vi.mocked(isPersonalEventsNotificationEnabled).mockReturnValue(true);
});
describe('durable Android reminder rules', () => {
  it('stores calendar rules rather than an expiring list of dates', () => {
    const plan = buildDurableReminderPlan(structuredClone(DEFAULT_PRACTICE_REMINDER_SETTINGS), 'vi');
    expect(plan.version).toBe(1);
    expect(plan.daily).toHaveLength(2);
    expect(Object.values(plan.lunar).length).toBeGreaterThan(300);
    expect(plan.lunar['2-19-30-0'].morning.title).toContain('Quán Thế Âm');
    expect(plan.lunar['2-19-30-1']?.morning?.title || '').not.toContain('Quán Thế Âm');
    expect(JSON.stringify(plan)).not.toContain('expiresAt');
  });
  it('preserves day 30 feast observance in a short lunar month', () => {
    const plan = buildDurableReminderPlan(structuredClone(DEFAULT_PRACTICE_REMINDER_SETTINGS), 'vi');
    expect(plan.lunar['9-29-29-0'].morning.title).toContain('Dược Sư');
  });
  it('honors disabled feast days and an empty daily schedule', () => {
    const settings = structuredClone(DEFAULT_PRACTICE_REMINDER_SETTINGS);
    settings.dailySchedules = [];
    settings.lunar.viaPhat = false;
    const plan = buildDurableReminderPlan(settings, 'vi');
    expect(plan.daily).toEqual([]);
    expect(plan.lunar['2-19-30-0']?.morning?.title || '').not.toContain('Quán Thế Âm');
  });
  it('adds personal timing without changing legacy lunar flags, messages or daily rules', () => {
    const settings = structuredClone(DEFAULT_PRACTICE_REMINDER_SETTINGS);
    const before = buildDurableReminderPlan(settings);
    settings.personal = { beforeEnabled: false, dayEnabled: true, daysBefore: 100, beforeTime: '23:59', dayTime: '00:00' };
    const after = buildDurableReminderPlan(settings);
    expect(after.personalTiming).toEqual(settings.personal);
    expect(after.eve).toBe(before.eve);
    expect(after.morning).toBe(before.morning);
    expect(after.lunar).toEqual(before.lunar);
    expect(after.daily).toEqual(before.daily);
  });
  it('binds each native plan to its current principal without putting that identity into the public cache', () => {
    const settings = structuredClone(DEFAULT_PRACTICE_REMINDER_SETTINGS);
    const alice = buildDurableReminderPlan(settings);
    session.id = 'bob';
    const bob = buildDurableReminderPlan(settings);
    session.id = null;
    const guest = buildDurableReminderPlan(settings);
    expect(alice.personalOwner).toBe('alice');
    expect(bob.personalOwner).toBe('bob');
    expect(guest.personalOwner).toBeNull();
    expect(bob.lunar).toEqual(alice.lunar);
    expect(guest.lunar).toEqual(alice.lunar);
    expect(JSON.stringify(guest.lunar)).not.toContain('alice');
  });
  it('reuses only public lunar messages while reading current personal data and daily settings', () => {
    const settings = structuredClone(DEFAULT_PRACTICE_REMINDER_SETTINGS);
    buildDurableReminderPlan(settings, 'en');
    vi.mocked(getLunarEventForLunarDay).mockClear();
    const first = buildDurableReminderPlan(settings, 'vi');
    expect(getLunarEventForLunarDay).toHaveBeenCalledTimes(1416);
    const expectedTitle = first.lunar['2-19-30-0'].morning!.title;
    first.lunar['2-19-30-0'].morning!.title = 'Caller changed its own plan';
    settings.dailySchedules[0].time = '07:45';
    settings.soundEnabled = false;
    settings.personal = { beforeEnabled: true, dayEnabled: false, daysBefore: 7, beforeTime: '20:00', dayTime: '06:00' };
    const personal = [{ id: 'anniversary', title: 'Current event', lunarDay: 1, lunarMonth: 1,
      type: 'khac' as const, createdAt: '2026-12-03T00:00:00Z' }];
    vi.mocked(loadPersonalLunarEvents).mockReturnValue(personal);
    const next = buildDurableReminderPlan(settings, 'vi');
    expect(getLunarEventForLunarDay).toHaveBeenCalledTimes(1416);
    expect(next.lunar['2-19-30-0'].morning!.title).toBe(expectedTitle);
    expect(next.personal).toEqual(personal);
    expect(next.personalTiming).toEqual(settings.personal);
    expect(next.daily[0]).toMatchObject({ hour: 7, minute: 45 });
    expect(next.sound).toBe(false);
    vi.mocked(isPersonalEventsNotificationEnabled).mockReturnValue(false);
    expect(buildDurableReminderPlan(settings, 'vi').personal).toEqual([]);
    expect(getLunarEventForLunarDay).toHaveBeenCalledTimes(1416);
  });
  it.each(['thoKhangBaoGiam', 'thapTrai', 'viaPhat', 'notifyEveBefore', 'notifyMorningOf'] as const)(
    'recompiles the public messages after changing %s', flag => {
      const settings = structuredClone(DEFAULT_PRACTICE_REMINDER_SETTINGS);
      buildDurableReminderPlan(settings, 'en');
      const before = buildDurableReminderPlan(settings, 'vi');
      vi.mocked(getLunarEventForLunarDay).mockClear();
      settings.lunar[flag] = !settings.lunar[flag];
      const after = buildDurableReminderPlan(settings, 'vi');
      expect(getLunarEventForLunarDay).toHaveBeenCalledTimes(1416);
      expect(after.lunar).not.toEqual(before.lunar);
    },
  );
  it('recompiles translated messages and skips lunar calculations when reminders are disabled', () => {
    const settings = structuredClone(DEFAULT_PRACTICE_REMINDER_SETTINGS);
    const viPlan = buildDurableReminderPlan(settings, 'vi');
    vi.mocked(getLunarEventForLunarDay).mockClear();
    const enPlan = buildDurableReminderPlan(settings, 'en');
    expect(getLunarEventForLunarDay).toHaveBeenCalledTimes(1416);
    expect(enPlan.lunar['2-19-30-0'].morning!.title).not.toBe(viPlan.lunar['2-19-30-0'].morning!.title);
    vi.mocked(getLunarEventForLunarDay).mockClear();
    settings.masterEnabled = false;
    expect(buildDurableReminderPlan(settings, 'en')).toMatchObject({ enabled: false, lunar: {}, daily: [], personal: [] });
    expect(getLunarEventForLunarDay).not.toHaveBeenCalled();
    settings.masterEnabled = true;
    expect(buildDurableReminderPlan(settings, 'en').lunar).toEqual(enPlan.lunar);
    expect(getLunarEventForLunarDay).not.toHaveBeenCalled();
  });
});
