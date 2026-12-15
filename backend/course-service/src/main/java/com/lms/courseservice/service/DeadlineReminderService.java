package com.lms.courseservice.service;

import com.lms.courseservice.client.EnrollmentClient;
import com.lms.courseservice.event.PlatformNotice;
import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.*;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Sends deadline reminders through the platform notice outbox.
 *
 * <ul>
 *   <li>Assignments: "due soon" (default 48 h before), "final" (2 h before) and one "overdue"
 *       notice within 24 h after the deadline when nothing was handed in.</li>
 *   <li>Quizzes: "due soon" (24 h) and "final" (1 h); no overdue notice, a closed quiz cannot be
 *       taken any more.</li>
 * </ul>
 *
 * <p>Only the most urgent stage that applies is sent, so a job that was down for a while does not
 * send a burst of stale reminders. Work that is already done (assignment submitted or accepted,
 * quiz passed) gets nothing. Each reminder is recorded in {@code deadline_reminders} in the same
 * transaction that writes the notice to the outbox: the primary key makes the job idempotent, so a
 * restart, a crash half-way or a second instance never sends one twice. Moving a deadline or
 * granting an extension changes the due date in the key, which allows reminders for the new date.
 * Whether a reminder shows up and is e-mailed is decided by notification-service from the
 * student's preferences.
 */
@Slf4j
@Service
public class DeadlineReminderService {

    public enum Stage {
        DUE_SOON,
        FINAL,
        OVERDUE,
    }

    public record Rules(Duration soon, Duration last, boolean overdue) {}

    record Target(
        UUID lesson,
        UUID course,
        String title,
        String courseTitle,
        boolean isQuiz,
        Instant opens,
        Instant due
    ) {}

    private final JdbcTemplate jdbc;
    private final EnrollmentClient enrollments;
    private final PlatformEvents events;
    private final TransactionTemplate tx;
    private final boolean enabled;
    private final Rules assignment;
    private final Rules quiz;
    private final Duration overdueWindow;

    public DeadlineReminderService(
        JdbcTemplate jdbc,
        EnrollmentClient enrollments,
        PlatformEvents events,
        PlatformTransactionManager transactions,
        @Value("${reminders.enabled:true}") boolean enabled,
        @Value("${reminders.assignment.soon:PT48H}") Duration assignmentSoon,
        @Value("${reminders.assignment.final:PT2H}") Duration assignmentFinal,
        @Value("${reminders.quiz.soon:PT24H}") Duration quizSoon,
        @Value("${reminders.quiz.final:PT1H}") Duration quizFinal,
        @Value("${reminders.overdue-window:PT24H}") Duration overdueWindow
    ) {
        this.jdbc = jdbc;
        this.enrollments = enrollments;
        this.events = events;
        this.tx = new TransactionTemplate(transactions);
        this.enabled = enabled;
        this.assignment = new Rules(assignmentSoon, assignmentFinal, true);
        this.quiz = new Rules(quizSoon, quizFinal, false);
        this.overdueWindow = overdueWindow;
    }

    /**
     * The reminder stage due for one student now, or null. {@code status} is the student's
     * assignment submission status (null when nothing was handed in); {@code passed} whether they
     * passed the quiz.
     */
    static Stage stage(
        Instant now,
        Instant opens,
        Instant due,
        boolean isQuiz,
        String status,
        boolean passed,
        Rules rules,
        Duration overdueWindow
    ) {
        if (due == null) return null;
        if (isQuiz ? passed : "SUBMITTED".equals(status) || "ACCEPTED".equals(status)) return null;
        if (opens != null && now.isBefore(opens)) return null;
        if (now.isBefore(due)) {
            var remaining = Duration.between(now, due);
            if (remaining.compareTo(rules.last()) <= 0) return Stage.FINAL;
            if (remaining.compareTo(rules.soon()) <= 0) return Stage.DUE_SOON;
            return null;
        }
        if (!rules.overdue() || status != null) return null;
        return Duration.between(due, now).compareTo(overdueWindow) <= 0 ? Stage.OVERDUE : null;
    }

    @Scheduled(
        initialDelayString = "${reminders.initial-delay:60000}",
        fixedDelayString = "${reminders.interval:600000}"
    )
    public void run() {
        if (!enabled) return;
        int sent = 0;
        try {
            for (var target : targets(Instant.now())) sent += remind(target);
        } catch (RuntimeException e) {
            log.warn("Deadline reminder run stopped: {}", e.getClass().getSimpleName());
        }
        if (sent > 0) log.info("Deadline reminders queued: {}", sent);
    }

    List<Target> targets(Instant now) {
        Duration lead = assignment.soon().compareTo(quiz.soon()) >= 0 ? assignment.soon() : quiz.soon();
        var from = OffsetDateTime.ofInstant(now.minus(overdueWindow), ZoneOffset.UTC);
        var to = OffsetDateTime.ofInstant(now.plus(lead), ZoneOffset.UTC);
        return jdbc.query(
            "select d.lesson_id,d.course_id,d.opens_at,d.due_at,l.title,l.type,c.title course_title " +
                "from assessment_deadlines d join lessons l on l.id=d.lesson_id join courses c on c.id=d.course_id " +
                "where c.status='PUBLISHED' and d.due_at is not null and (d.due_at between ? and ? or exists(" +
                "select 1 from deadline_extensions x where x.lesson_id=d.lesson_id and x.due_at between ? and ?)) " +
                "order by d.due_at limit 2000",
            (r, i) ->
                new Target(
                    r.getObject("lesson_id", UUID.class),
                    r.getObject("course_id", UUID.class),
                    r.getString("title"),
                    r.getString("course_title"),
                    "QUIZ".equals(r.getString("type")),
                    AssessmentPlanService.instant(r, "opens_at"),
                    AssessmentPlanService.instant(r, "due_at")
                ),
            from,
            to,
            from,
            to
        );
    }

    /** Reminders for one assessment, a page of students at a time. Returns how many were queued. */
    int remind(Target target) {
        int sent = 0;
        UUID after = null;
        while (true) {
            EnrollmentClient.CourseStudents page;
            try {
                page = enrollments.courseStudents(target.course(), after, 500, false);
            } catch (RuntimeException e) {
                // Enrollment service unavailable: the next run retries; nothing was recorded yet.
                log.warn("Reminder roster unavailable for lesson {}", target.lesson());
                return sent;
            }
            if (page == null || !page.success() || page.data() == null || page.data().isEmpty()) return sent;
            var students = page.data();
            Integer queued = tx.execute(status -> remindPage(target, students, Instant.now()));
            sent += queued == null ? 0 : queued;
            if (students.size() < 500) return sent;
            after = students.getLast().studentId();
        }
    }

    private int remindPage(Target target, List<EnrollmentClient.CourseStudent> students, Instant now) {
        var ids = students.stream().map(EnrollmentClient.CourseStudent::studentId).toArray(UUID[]::new);
        Map<UUID, Instant> extended = new HashMap<>();
        jdbc.query(
            con -> {
                var ps = con.prepareStatement(
                    "select student_id,due_at from deadline_extensions where lesson_id=? and student_id = any(?)"
                );
                ps.setObject(1, target.lesson());
                ps.setArray(2, con.createArrayOf("uuid", ids));
                return ps;
            },
            (org.springframework.jdbc.core.RowCallbackHandler) r ->
                extended.put(r.getObject("student_id", UUID.class), AssessmentPlanService.instant(r, "due_at"))
        );
        Map<UUID, String> statuses = new HashMap<>();
        Set<UUID> passed = new HashSet<>();
        jdbc.query(
            con -> {
                var ps = con.prepareStatement(
                    target.isQuiz()
                        ? "select distinct student_id,'PASSED' status from quiz_attempts where lesson_id=? and passed and student_id = any(?)"
                        : "select student_id,status from assignment_submissions where lesson_id=? and student_id = any(?)"
                );
                ps.setObject(1, target.lesson());
                ps.setArray(2, con.createArrayOf("uuid", ids));
                return ps;
            },
            (org.springframework.jdbc.core.RowCallbackHandler) r -> {
                var id = r.getObject("student_id", UUID.class);
                if (target.isQuiz()) passed.add(id);
                else statuses.put(id, r.getString("status"));
            }
        );
        int sent = 0;
        for (var student : students) {
            Instant due = target.due();
            var extension = extended.get(student.studentId());
            if (extension != null && extension.isAfter(due)) due = extension;
            var stage = stage(
                now,
                target.opens(),
                due,
                target.isQuiz(),
                statuses.get(student.studentId()),
                passed.contains(student.studentId()),
                target.isQuiz() ? quiz : assignment,
                overdueWindow
            );
            if (stage == null) continue;
            int inserted = jdbc.update(
                "insert into deadline_reminders(lesson_id,student_id,stage,due_at) values(?,?,?,?) on conflict do nothing",
                target.lesson(),
                student.studentId(),
                stage.name(),
                OffsetDateTime.ofInstant(due, ZoneOffset.UTC)
            );
            if (inserted == 0) continue;
            events.enqueue(notice(target, student, stage, due));
            sent++;
        }
        return sent;
    }

    static PlatformNotice notice(Target target, EnrollmentClient.CourseStudent student, Stage stage, Instant due) {
        var params = new LinkedHashMap<String, Object>();
        params.put("lesson", target.title());
        params.put("course", target.courseTitle());
        params.put("type", target.isQuiz() ? "QUIZ" : "ASSIGNMENT");
        params.put("dueAt", due.toString());
        String subject = switch (stage) {
            case DUE_SOON -> target.isQuiz() ? "Yaklaşan test son tarihi" : "Yaklaşan ödev son tarihi";
            case FINAL -> target.isQuiz() ? "Testin kapanmasına az kaldı" : "Ödev teslimine az kaldı";
            case OVERDUE -> "Ödev teslim tarihi geçti";
        };
        return new PlatformNotice(
            // Deterministic id: even if the same reminder were queued twice, the outbox and the
            // notification-service delivery table would keep only one.
            UUID.nameUUIDFromBytes(
                (target.lesson() + ":" + student.studentId() + ":" + stage + ":" + due).getBytes(
                    java.nio.charset.StandardCharsets.UTF_8
                )
            ),
            student.studentId(),
            target.course(),
            subject,
            target.title() + " · " + target.courseTitle(),
            "/learn/" + student.enrollmentId() + "?lesson=" + target.lesson(),
            "DEADLINE_" + stage.name(),
            null,
            params
        );
    }
}
