package com.lms.enrollmentservice.service;

import static org.junit.jupiter.api.Assertions.*;

import jakarta.validation.Validation;
import java.sql.ResultSet;
import java.time.LocalDate;
import java.util.UUID;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;
import org.springframework.jdbc.core.ConnectionCallback;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

/**
 * Runs every migration against a real PostgreSQL and checks the study-time trigger, the study-day
 * time zone, streaks and leaderboard privacy end to end. Each run uses a fresh schema.
 *
 * Run with: -Dlms.db.url=jdbc:postgresql://localhost:5432/postgres -Dlms.db.user=... -Dlms.db.password=...
 */
@EnabledIfSystemProperty(named = "lms.db.url", matches = ".+")
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class AchievementDatabaseTest {

    private final String schema = "achievements_" + UUID.randomUUID().toString().replace("-", "");
    private JdbcTemplate jdbc;
    private AchievementService service;
    private LocalDate today;

    @BeforeAll
    void migrate() {
        String url = System.getProperty("lms.db.url");
        var admin = new JdbcTemplate(new DriverManagerDataSource(url, System.getProperty("lms.db.user"), System.getProperty("lms.db.password")));
        admin.execute("create schema " + schema);
        var dataSource = new DriverManagerDataSource(
            url + (url.contains("?") ? "&" : "?") + "currentSchema=" + schema,
            System.getProperty("lms.db.user"),
            System.getProperty("lms.db.password")
        );
        Flyway.configure().dataSource(dataSource).schemas(schema).locations("classpath:db/migration").load().migrate();
        jdbc = new JdbcTemplate(dataSource);
        service = new AchievementService(jdbc);
        today = jdbc.queryForObject("select lms_today()", LocalDate.class);
    }

    @AfterAll
    void drop() {
        if (jdbc != null) jdbc.execute("drop schema " + schema + " cascade");
    }

    private UUID enrollment(UUID student, String status) {
        UUID id = UUID.randomUUID();
        jdbc.update("insert into enrollments(id, student_id, course_id, status) values(?,?,?,?)", id, student, UUID.randomUUID(), status);
        return id;
    }

    private void studied(UUID student, LocalDate day, long minutes) {
        jdbc.update(
            "insert into study_daily(student_id, day, watched_millis) values(?,?,?) on conflict(student_id, day) do update set watched_millis=study_daily.watched_millis+excluded.watched_millis",
            student, day, minutes * 60_000
        );
    }

    @Test
    void triggerCreditsWatchedTimeAndCountsACompletionOnlyOnce() {
        UUID student = UUID.randomUUID();
        UUID enrollment = enrollment(student, "ACTIVE");
        UUID progress = UUID.randomUUID();
        jdbc.update(
            "insert into lesson_progress(id, enrollment_id, lesson_id, section_id, status) values(?,?,?,?, 'IN_PROGRESS')",
            progress, enrollment, UUID.randomUUID(), UUID.randomUUID()
        );
        jdbc.update("update lesson_progress set credited_millis=600000 where id=?", progress);
        jdbc.update("update lesson_progress set status='COMPLETED', completed_at=now() where id=?", progress);
        // Saving an already completed lesson again must not add another completion.
        jdbc.update("update lesson_progress set status='COMPLETED', watched_seconds=5 where id=?", progress);

        var summary = service.summary(student);
        assertEquals(today, summary.today());
        assertEquals(10, summary.weekMinutes());
        assertEquals(1, summary.weekLessons());
        assertTrue(summary.activeToday());
        assertEquals(1, summary.currentStreak());
        assertEquals(1, summary.totals().lessonsCompleted());
        assertTrue(summary.badges().stream().anyMatch(b -> b.code().equals("FIRST_LESSON") && b.earned()));
        assertFalse(summary.badges().stream().anyMatch(b -> b.code().equals("HOURS_1") && b.earned()));
    }

    @Test
    void streaksAndCompletedCoursesComeFromStoredHistory() {
        UUID student = UUID.randomUUID();
        enrollment(student, "COMPLETED");
        enrollment(student, "REFUNDED");
        studied(student, today.minusDays(1), 20);
        studied(student, today.minusDays(2), 20);
        studied(student, today.minusDays(3), 25);
        studied(student, today.minusDays(10), 5);

        var summary = service.summary(student);
        assertFalse(summary.activeToday());
        assertEquals(3, summary.currentStreak(), "yesterday's streak is still current today");
        assertEquals(3, summary.longestStreak());
        assertEquals(70, summary.totals().totalMinutes());
        assertEquals(1, summary.totals().coursesCompleted(), "refunded courses do not count");
        assertTrue(summary.badges().stream().anyMatch(b -> b.code().equals("STREAK_3") && b.earned()));
        assertTrue(summary.badges().stream().anyMatch(b -> b.code().equals("FIRST_COURSE") && b.earned()));
        assertEquals(AchievementCalculator.weekStart(today), summary.week().getFirst().day());
    }

    @Test
    void studyDaysFollowTheConfiguredTimeZone() {
        boolean[] matches = new boolean[2];
        jdbc.execute((ConnectionCallback<Void>) connection -> {
            try (var statement = connection.createStatement()) {
                ResultSet rs = statement.executeQuery("select lms_today() = (now() at time zone 'Europe/Istanbul')::date");
                rs.next();
                matches[0] = rs.getBoolean(1);
                statement.execute("set lms.timezone = 'Pacific/Kiritimati'");
                rs = statement.executeQuery("select lms_today() = (now() at time zone 'Pacific/Kiritimati')::date");
                rs.next();
                matches[1] = rs.getBoolean(1);
            }
            return null;
        });
        assertTrue(matches[0], "defaults to Istanbul time");
        assertTrue(matches[1], "follows lms.timezone when set");
    }

    @Test
    void leaderboardShowsOnlyOptedInLearnersAndOnlyThisWeek() {
        UUID ada = UUID.randomUUID(), ben = UUID.randomUUID(), hidden = UUID.randomUUID(), idle = UUID.randomUUID();
        var monday = AchievementCalculator.weekStart(today);
        studied(ada, monday, 30);
        studied(ada, monday.minusDays(1), 500); // last week: does not count
        studied(ben, monday, 50);
        studied(hidden, monday, 100);
        service.updateLeaderboard(ada, new AchievementService.LeaderboardSettings(true, "  Ada   L. "));
        service.updateLeaderboard(ben, new AchievementService.LeaderboardSettings(true, "Ben"));
        service.updateLeaderboard(hidden, new AchievementService.LeaderboardSettings(false, "Gizli"));
        service.updateLeaderboard(idle, new AchievementService.LeaderboardSettings(true, "Idle"));

        var board = service.leaderboard(ada);
        var names = board.entries().stream().map(AchievementService.LeaderboardEntry::displayName).toList();
        assertTrue(names.indexOf("Ben") < names.indexOf("Ada L."), names.toString());
        assertFalse(names.contains("Gizli"), "learners who did not opt in are never listed");
        assertFalse(names.contains("Idle"), "learners without study time this week are not listed");
        var me = board.entries().stream().filter(AchievementService.LeaderboardEntry::me).findFirst().orElseThrow();
        assertEquals("Ada L.", me.displayName(), "names are trimmed and spaces collapsed");
        assertEquals(30, me.minutes());
        assertEquals(me.rank(), board.myRank());
        assertTrue(board.visible());

        var hiddenView = service.leaderboard(hidden);
        assertFalse(hiddenView.visible());
        assertNull(hiddenView.myRank());
        assertEquals(100, hiddenView.myMinutes());
    }

    @Test
    void nicknamesAreValidatedBeforeTheyAreShownToOthers() {
        var validator = Validation.buildDefaultValidatorFactory().getValidator();
        for (String ok : new String[] { "Ece K.", "Çağrı_99", "ab" })
            assertTrue(validator.validate(new AchievementService.LeaderboardSettings(true, ok)).isEmpty(), ok);
        for (String bad : new String[] { "<script>", "a", "1234", "   ", "x".repeat(41), "https://spam.example" })
            assertFalse(validator.validate(new AchievementService.LeaderboardSettings(true, bad)).isEmpty(), bad);
    }
}
