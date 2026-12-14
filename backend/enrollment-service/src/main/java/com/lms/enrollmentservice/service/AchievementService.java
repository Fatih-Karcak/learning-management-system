package com.lms.enrollmentservice.service;

import com.lms.enrollmentservice.service.AchievementCalculator.Badge;
import com.lms.enrollmentservice.service.AchievementCalculator.Day;
import com.lms.enrollmentservice.service.AchievementCalculator.Totals;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeSet;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Weekly progress, streaks, badges and the opt-in weekly leaderboard. Everything is derived from
 * verified data: watched time comes from server-credited video ranges and completions from the
 * progress rules, so none of it can be raised by the client.
 */
@Service
@RequiredArgsConstructor
public class AchievementService {

    static final int LEADERBOARD_SIZE = 10;

    private final JdbcTemplate jdbc;

    public record Summary(
        LocalDate today,
        LocalDate weekStart,
        List<Day> week,
        long weekMinutes,
        int weekLessons,
        int currentStreak,
        int longestStreak,
        boolean activeToday,
        Totals totals,
        List<Badge> badges
    ) {}

    public record LeaderboardEntry(int rank, String displayName, long minutes, boolean me) {}

    public record Leaderboard(
        LocalDate weekStart,
        boolean visible,
        String displayName,
        Long myRank,
        long myMinutes,
        List<LeaderboardEntry> entries
    ) {}

    /** Letters (any language), digits, spaces and . _ - only; the name is shown to other learners. */
    public record LeaderboardSettings(
        boolean visible,
        @NotNull @Pattern(regexp = "^(?=.*\\p{L})[\\p{L}\\p{N} ._-]{2,40}$", message = "Takma ad 2–40 karakter olmalı; harf, rakam, boşluk ve . _ - kullanılabilir")
        String displayName
    ) {}

    @Transactional(readOnly = true)
    public Summary summary(UUID student) {
        LocalDate today = jdbc.queryForObject("select lms_today()", LocalDate.class);
        var active = new TreeSet<LocalDate>();
        var days = new HashMap<LocalDate, Day>();
        var millisByDay = new HashMap<LocalDate, Long>();
        long totalMillis = 0;
        for (var row : jdbc.queryForList(
            "select day, watched_millis, lessons_completed from study_daily where student_id=? and (watched_millis>0 or lessons_completed>0) order by day",
            student
        )) {
            LocalDate day = ((java.sql.Date) row.get("day")).toLocalDate();
            long millis = ((Number) row.get("watched_millis")).longValue();
            int lessons = ((Number) row.get("lessons_completed")).intValue();
            totalMillis += millis;
            active.add(day);
            days.put(day, new Day(day, millis / 60_000, lessons));
            millisByDay.put(day, millis);
        }
        long lessonsCompleted = jdbc.queryForObject(
            "select count(*) from lesson_progress p join enrollments e on e.id=p.enrollment_id where e.student_id=? and e.status in('ACTIVE','COMPLETED') and p.status='COMPLETED'",
            Long.class,
            student
        );
        long coursesCompleted = jdbc.queryForObject(
            "select count(*) from enrollments where student_id=? and status='COMPLETED'",
            Long.class,
            student
        );
        int longest = AchievementCalculator.longestStreak(active);
        var totals = new Totals(lessonsCompleted, coursesCompleted, totalMillis / 60_000, longest);
        var week = AchievementCalculator.week(days, today);
        // Summed from milliseconds, so short sessions on several days are not lost to rounding.
        long weekMillis = week.stream().mapToLong(d -> millisByDay.getOrDefault(d.day(), 0L)).sum();
        return new Summary(
            today,
            AchievementCalculator.weekStart(today),
            week,
            weekMillis / 60_000,
            week.stream().mapToInt(Day::lessons).sum(),
            AchievementCalculator.currentStreak(active, today),
            longest,
            active.contains(today),
            totals,
            AchievementCalculator.badges(totals)
        );
    }

    @Transactional(readOnly = true)
    public Leaderboard leaderboard(UUID student) {
        LocalDate weekStart = jdbc.queryForObject("select date_trunc('week', lms_today())::date", LocalDate.class);
        var profile = jdbc.queryForList(
            "select display_name, visible from leaderboard_profiles where student_id=?",
            student
        );
        boolean visible = !profile.isEmpty() && Boolean.TRUE.equals(profile.getFirst().get("visible"));
        String name = profile.isEmpty() ? null : (String) profile.getFirst().get("display_name");
        String weekly =
            "select p.student_id, p.display_name, sum(d.watched_millis)/60000 as minutes " +
            "from leaderboard_profiles p join study_daily d on d.student_id=p.student_id and d.day>=? " +
            "where p.visible group by p.student_id, p.display_name having sum(d.watched_millis)>=60000";
        var rows = jdbc.queryForList(
            "select * from (" + weekly + ") w order by minutes desc, display_name, student_id limit ?",
            weekStart,
            LEADERBOARD_SIZE
        );
        var entries = new java.util.ArrayList<LeaderboardEntry>(rows.size());
        for (int i = 0; i < rows.size(); i++) {
            var row = rows.get(i);
            entries.add(new LeaderboardEntry(
                i + 1,
                (String) row.get("display_name"),
                ((Number) row.get("minutes")).longValue(),
                student.equals(row.get("student_id"))
            ));
        }
        long myMinutes = jdbc.queryForObject(
            "select coalesce(sum(watched_millis),0)/60000 from study_daily where student_id=? and day>=?",
            Long.class,
            student,
            weekStart
        );
        Long myRank = null;
        if (visible && myMinutes > 0) myRank = 1 + jdbc.queryForObject(
            "select count(*) from (" + weekly + ") w where minutes > ?",
            Long.class,
            weekStart,
            myMinutes
        );
        return new Leaderboard(weekStart, visible, name, myRank, myMinutes, entries);
    }

    @Transactional
    public void updateLeaderboard(UUID student, LeaderboardSettings settings) {
        jdbc.update(
            "insert into leaderboard_profiles(student_id, display_name, visible, updated_at) values(?,?,?,now()) " +
            "on conflict(student_id) do update set display_name=excluded.display_name, visible=excluded.visible, updated_at=now()",
            student,
            settings.displayName().trim().replaceAll("\\s+", " "),
            settings.visible()
        );
    }

    /** Included in the personal data export. */
    public List<Map<String, Object>> profileForExport(UUID student) {
        return jdbc.queryForList("select * from leaderboard_profiles where student_id=?", student);
    }
}
