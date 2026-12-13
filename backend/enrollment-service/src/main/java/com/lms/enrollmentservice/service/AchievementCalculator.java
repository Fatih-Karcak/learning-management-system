package com.lms.enrollmentservice.service;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.temporal.TemporalAdjusters;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.NavigableSet;
import java.util.function.ToLongFunction;

/**
 * Streak and badge rules, kept free of the database so their edge cases can be tested directly.
 * A day is active when the learner watched verified video time or finished a lesson.
 */
public final class AchievementCalculator {

    private AchievementCalculator() {}

    public record Totals(long lessonsCompleted, long coursesCompleted, long totalMinutes, int longestStreak) {}

    public record Badge(String code, String metric, boolean earned, long progress, long target) {}

    public record Day(LocalDate day, long minutes, int lessons) {}

    private record Rule(String code, String metric, long target, ToLongFunction<Totals> value) {}

    /** Ordered from first steps to long-term goals; codes are translated by the client. */
    private static final List<Rule> RULES = List.of(
        new Rule("FIRST_LESSON", "lessons", 1, Totals::lessonsCompleted),
        new Rule("STREAK_3", "streak", 3, Totals::longestStreak),
        new Rule("HOURS_1", "minutes", 60, Totals::totalMinutes),
        new Rule("LESSONS_10", "lessons", 10, Totals::lessonsCompleted),
        new Rule("FIRST_COURSE", "courses", 1, Totals::coursesCompleted),
        new Rule("STREAK_7", "streak", 7, Totals::longestStreak),
        new Rule("HOURS_10", "minutes", 600, Totals::totalMinutes),
        new Rule("LESSONS_50", "lessons", 50, Totals::lessonsCompleted),
        new Rule("COURSES_5", "courses", 5, Totals::coursesCompleted),
        new Rule("STREAK_30", "streak", 30, Totals::longestStreak)
    );

    /**
     * Consecutive active days ending today. A streak that ended yesterday is still current: the
     * learner has until the end of today to continue it.
     */
    public static int currentStreak(NavigableSet<LocalDate> activeDays, LocalDate today) {
        LocalDate cursor = activeDays.contains(today) ? today : today.minusDays(1);
        int streak = 0;
        while (activeDays.contains(cursor)) {
            streak++;
            cursor = cursor.minusDays(1);
        }
        return streak;
    }

    public static int longestStreak(NavigableSet<LocalDate> activeDays) {
        int longest = 0;
        int run = 0;
        LocalDate previous = null;
        for (LocalDate day : activeDays) {
            run = previous != null && previous.plusDays(1).equals(day) ? run + 1 : 1;
            longest = Math.max(longest, run);
            previous = day;
        }
        return longest;
    }

    public static List<Badge> badges(Totals totals) {
        var badges = new ArrayList<Badge>(RULES.size());
        for (Rule rule : RULES) {
            long value = Math.max(0, rule.value().applyAsLong(totals));
            badges.add(new Badge(rule.code(), rule.metric(), value >= rule.target(), Math.min(value, rule.target()), rule.target()));
        }
        return badges;
    }

    public static LocalDate weekStart(LocalDate today) {
        return today.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
    }

    /** Monday to Sunday of the current week, including days without activity. */
    public static List<Day> week(Map<LocalDate, Day> days, LocalDate today) {
        LocalDate start = weekStart(today);
        var week = new ArrayList<Day>(7);
        for (int i = 0; i < 7; i++) {
            LocalDate day = start.plusDays(i);
            week.add(days.getOrDefault(day, new Day(day, 0, 0)));
        }
        return week;
    }
}
