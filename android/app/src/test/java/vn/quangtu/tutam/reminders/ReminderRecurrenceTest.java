package vn.quangtu.tutam.reminders;

import static org.junit.Assert.*;
import org.junit.Test;
import java.util.*;

public class ReminderRecurrenceTest {
    @Test public void earlyWakeupGraceAppliesOnlyToAlarmTickWithinWindow() {
        long now = 1_760_000_000_000L;
        long since = now - 60_000L;
        long targetSlightlyAhead = now + 5_000L;
        long targetFarAhead = now + 60_000L;

        assertFalse("replace()/boot tick must not deliver future alarms early",
            ReminderScheduler.isOccurrenceDue(targetSlightlyAhead, since, now, false));
        assertTrue("AlarmManager wakeup within grace window must deliver immediately",
            ReminderScheduler.isOccurrenceDue(targetSlightlyAhead, since, now, true));
        assertFalse("AlarmManager wakeup must not deliver alarms beyond grace window",
            ReminderScheduler.isOccurrenceDue(targetFarAhead, since, now, true));
        assertTrue("Exact/past occurrence inside (since, now] is due for both paths",
            ReminderScheduler.isOccurrenceDue(now, since, now, false));
        assertFalse("Occurrence at or before since is not due",
            ReminderScheduler.isOccurrenceDue(since, since, now, true));
    }

    @Test public void upcomingAlarmTimesSkipsDeliveredAndDeduplicatesAcrossOvernightSlots() {
        long base = 1_760_000_000_000L;
        Calendar c1 = Calendar.getInstance(TimeZone.getTimeZone("Asia/Ho_Chi_Minh"));
        c1.setTimeInMillis(base + 5_000L); // slightly ahead due to early wakeup
        Calendar c2 = Calendar.getInstance(TimeZone.getTimeZone("Asia/Ho_Chi_Minh"));
        c2.setTimeInMillis(base + 3_600_000L);
        Calendar c3 = Calendar.getInstance(TimeZone.getTimeZone("Asia/Ho_Chi_Minh"));
        c3.setTimeInMillis(base + 36_000_000L); // overnight 05:30

        ReminderSchedule.Occurrence earlyDelivered = new ReminderSchedule.Occurrence(c1, "daily:morning", "Morning", "Body", "/tu-tap", false);
        ReminderSchedule.Occurrence evening1 = new ReminderSchedule.Occurrence(c2, "daily:evening", "Evening", "Body", "/tu-tap", false);
        ReminderSchedule.Occurrence evening2 = new ReminderSchedule.Occurrence(c2, 1, "Lunar eve", "Body", "/tu-tap", false);
        ReminderSchedule.Occurrence overnightMorning = new ReminderSchedule.Occurrence(c3, "daily:morning-next", "Next Morning", "Body", "/tu-tap", false);

        Set<String> delivered = new HashSet<>(Collections.singletonList(earlyDelivered.key));
        List<Long> times = ReminderScheduler.upcomingAlarmTimes(
            Arrays.asList(earlyDelivered, evening1, evening2, overnightMorning),
            delivered,
            base,
            8
        );
        assertEquals(Arrays.asList(c2.getTimeInMillis(), c3.getTimeInMillis()), times);
    }

    @Test public void yearlyAnniversaryUsesTheOrdinaryMonthOnly() {
        assertTrue(ReminderSchedule.matchesLunarDate(15, 2, false, new int[]{15, 2, 2023, 0}, false));
        assertFalse(ReminderSchedule.matchesLunarDate(15, 2, false, new int[]{15, 2, 2023, 1}, false));
    }
    @Test public void monthlyAndLegacyMonthZeroRulesStillIncludeLeapMonths() {
        assertTrue(ReminderSchedule.matchesLunarDate(15, 2, true, new int[]{15, 2, 2023, 1}, false));
        assertTrue(ReminderSchedule.matchesLunarDate(15, 0, false, new int[]{15, 2, 2023, 1}, false));
    }
    @Test public void dayThirtyMovesOnlyToTheLastDayOfAShortMonth() {
        assertTrue(ReminderSchedule.matchesLunarDate(30, 12, false, new int[]{29, 12, 2025, 0}, true));
        assertFalse(ReminderSchedule.matchesLunarDate(30, 12, false, new int[]{29, 12, 2025, 0}, false));
        assertFalse(ReminderSchedule.matchesLunarDate(30, 12, false, new int[]{28, 12, 2025, 0}, false));
        assertTrue(ReminderSchedule.matchesLunarDate(30, 12, false, new int[]{30, 12, 2025, 0}, false));
    }
}
