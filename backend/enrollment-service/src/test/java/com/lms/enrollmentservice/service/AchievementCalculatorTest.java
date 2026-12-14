package com.lms.enrollmentservice.service;

import static org.junit.jupiter.api.Assertions.*;

import com.lms.enrollmentservice.service.AchievementCalculator.Day;
import com.lms.enrollmentservice.service.AchievementCalculator.Totals;
import java.time.LocalDate;
import java.util.Map;
import java.util.TreeSet;
import org.junit.jupiter.api.Test;

class AchievementCalculatorTest {

    private static final LocalDate TODAY = LocalDate.of(2026, 12, 16); // a Wednesday

    private static TreeSet<LocalDate> days(int... daysAgo) {
        var set = new TreeSet<LocalDate>();
        for (int d : daysAgo) set.add(TODAY.minusDays(d));
        return set;
    }

    @Test
    void streakCountsBackFromTodayOrYesterday() {
        assertEquals(3, AchievementCalculator.currentStreak(days(0, 1, 2, 5), TODAY));
        // Not studied yet today: yesterday's streak is still alive until midnight.
        assertEquals(2, AchievementCalculator.currentStreak(days(1, 2, 4), TODAY));
        // A missed day ends it.
        assertEquals(0, AchievementCalculator.currentStreak(days(2, 3, 4), TODAY));
        assertEquals(0, AchievementCalculator.currentStreak(new TreeSet<>(), TODAY));
    }

    @Test
    void longestStreakFindsTheBestRunAcrossGaps() {
        assertEquals(4, AchievementCalculator.longestStreak(days(0, 1, 5, 6, 7, 8, 20)));
        assertEquals(1, AchievementCalculator.longestStreak(days(3)));
        assertEquals(0, AchievementCalculator.longestStreak(new TreeSet<>()));
        // Across a month boundary.
        var set = new TreeSet<LocalDate>();
        set.add(LocalDate.of(2026, 1, 31));
        set.add(LocalDate.of(2026, 2, 1));
        assertEquals(2, AchievementCalculator.longestStreak(set));
    }

    @Test
    void weekRunsMondayToSundayAndFillsEmptyDays() {
        var monday = LocalDate.of(2026, 12, 14);
        var week = AchievementCalculator.week(Map.of(monday, new Day(monday, 25, 1)), TODAY);
        assertEquals(7, week.size());
        assertEquals(monday, week.getFirst().day());
        assertEquals(25, week.getFirst().minutes());
        assertEquals(LocalDate.of(2026, 12, 20), week.getLast().day());
        assertEquals(0, week.get(1).minutes());
        // Sunday belongs to the week that started on the previous Monday.
        assertEquals(monday, AchievementCalculator.weekStart(LocalDate.of(2026, 12, 20)));
    }

    @Test
    void badgesReportProgressTowardsTheirTarget() {
        var badges = AchievementCalculator.badges(new Totals(12, 0, 59, 3));
        var byCode = new java.util.HashMap<String, AchievementCalculator.Badge>();
        badges.forEach(b -> byCode.put(b.code(), b));
        assertTrue(byCode.get("FIRST_LESSON").earned());
        assertTrue(byCode.get("LESSONS_10").earned());
        assertEquals(10, byCode.get("LESSONS_10").progress());
        assertFalse(byCode.get("LESSONS_50").earned());
        assertEquals(12, byCode.get("LESSONS_50").progress());
        assertTrue(byCode.get("STREAK_3").earned());
        assertFalse(byCode.get("HOURS_1").earned());
        assertEquals(59, byCode.get("HOURS_1").progress());
        assertFalse(byCode.get("FIRST_COURSE").earned());
        assertEquals(10, badges.size());
    }
}
