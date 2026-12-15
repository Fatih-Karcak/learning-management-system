package com.lms.courseservice.service;

import com.lms.courseservice.client.EnrollmentClient;
import com.lms.courseservice.exception.CourseNotFoundException;
import com.lms.courseservice.exception.UnauthorizedException;
import com.lms.courseservice.security.AuthenticatedUser;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Clock;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.*;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.client.RestClientException;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.ObjectMapper;

/**
 * Deadlines, the student grade book and the instructor grading queue.
 *
 * <p>Every query here is scoped on the server: students only ever read rows with their own
 * {@code student_id}, instructors only rows of courses whose {@code instructor_id} is theirs
 * (the same rule {@link AssessmentService} applies to grading), and deadlines are written only by
 * people who can edit the course. Times are absolute instants (UTC); the browser formats them in
 * the viewer's own time zone.
 */
@Service
@RequiredArgsConstructor
public class AssessmentPlanService {

    /**
     * A student's effective due date, given the course row {@code d} and their extension {@code x}:
     * never earlier than the course deadline, and no deadline at all when the course has none.
     */
    static final String EFFECTIVE_DUE =
        "(case when d.due_at is null then null else greatest(d.due_at,x.due_at) end)";

    /** The course-wide due date, reported only when the student's effective date differs from it. */
    static Instant original(Instant course, Instant effective) {
        return course != null && effective != null && effective.isAfter(course) ? course : null;
    }

    private static final Instant EARLIEST = Instant.parse("2000-01-01T00:00:00Z");
    private static final Instant LATEST = Instant.parse("2100-01-01T00:00:00Z");

    private final JdbcTemplate jdbc;
    private final CourseAuthoringAccess authoring;
    private final CourseAccessPolicy access;
    private final EnrollmentClient enrollments;
    private final ObjectMapper json;
    private final Clock clock = Clock.systemUTC();

    public record Deadline(
        UUID lessonId,
        String lessonTitle,
        String sectionTitle,
        String type,
        Instant opensAt,
        Instant dueAt,
        /** Set when the reader has a personal extension: the course-wide date it replaces. */
        Instant originalDueAt
    ) {}

    public record DeadlineInput(Instant opensAt, Instant dueAt) {}

    public record PlanItem(
        UUID courseId,
        String courseTitle,
        UUID enrollmentId,
        UUID lessonId,
        String lessonTitle,
        String type,
        Instant opensAt,
        Instant dueAt,
        String state,
        Double score,
        Instant submittedAt,
        boolean late,
        Instant originalDueAt
    ) {}

    public record QuizGrade(
        UUID courseId,
        String courseTitle,
        UUID enrollmentId,
        UUID lessonId,
        String lessonTitle,
        int attempts,
        double bestScore,
        double lastScore,
        boolean passed,
        Integer passingScore,
        Instant lastAttemptAt
    ) {}

    public record AssignmentGrade(
        UUID courseId,
        String courseTitle,
        UUID enrollmentId,
        UUID lessonId,
        String lessonTitle,
        String status,
        Integer score,
        String feedback,
        Instant submittedAt,
        Instant gradedAt,
        Instant dueAt,
        boolean late,
        Instant originalDueAt
    ) {}

    /** Averages are null when nothing has been scored yet: never reported as zero. */
    public record Summary(
        UUID courseId,
        String courseTitle,
        int quizzesTaken,
        int quizzesPassed,
        Double quizAverage,
        int assignmentsSubmitted,
        int assignmentsAccepted,
        int assignmentsAwaiting,
        int assignmentsChangesRequested,
        Double assignmentAverage
    ) {}

    public record GradeBook(
        Summary overall,
        List<Summary> courses,
        List<QuizGrade> quizzes,
        List<AssignmentGrade> assignments
    ) {}

    public record QueueItem(
        UUID id,
        UUID courseId,
        String courseTitle,
        UUID lessonId,
        String lessonTitle,
        UUID studentId,
        String studentName,
        String status,
        Integer score,
        String excerpt,
        Instant submittedAt,
        Instant gradedAt,
        Instant dueAt,
        boolean late,
        int revision,
        Instant originalDueAt
    ) {}

    public record QueueDetail(
        QueueItem item,
        String content,
        String attachmentUrl,
        String feedback,
        List<Map<String, Object>> history
    ) {}

    public record QueueCourse(UUID id, String title, long waiting) {}

    public record QueueSummary(long waiting, long changesRequested, long accepted, List<QueueCourse> courses) {}

    // ---------------------------------------------------------------- time helpers

    private Instant now() {
        return clock.instant();
    }

    /** Reads a TIMESTAMPTZ column. */
    static Instant instant(ResultSet r, String column) throws SQLException {
        var value = r.getObject(column, OffsetDateTime.class);
        return value == null ? null : value.toInstant();
    }

    /** Reads a legacy TIMESTAMP column, which the services always write in UTC. */
    static Instant utc(ResultSet r, String column) throws SQLException {
        var value = r.getTimestamp(column);
        return value == null ? null : value.toLocalDateTime().toInstant(ZoneOffset.UTC);
    }

    private static OffsetDateTime param(Instant value) {
        return value == null ? null : OffsetDateTime.ofInstant(value, ZoneOffset.UTC);
    }

    // ---------------------------------------------------------------- deadlines

    private void requireCourse(UUID course) {
        if (
            jdbc.queryForObject("select count(*) from courses where id=?", Integer.class, course) == 0
        ) throw new CourseNotFoundException("Kurs bulunamadı");
    }

    private boolean editor(UUID course, AuthenticatedUser user) {
        return authoring.canEdit(course, user.id());
    }

    @Transactional(readOnly = true)
    public List<Deadline> courseDeadlines(UUID course, AuthenticatedUser user) {
        requireCourse(course);
        boolean staff = editor(course, user) || user.isAdmin();
        if (!staff) access.requireEnrolled(course, user.id());
        // Editors see the course-wide dates; a student sees their own effective date, which
        // includes a personal extension (the course-wide date is reported alongside it).
        UUID reader = staff ? new UUID(0, 0) : user.id();
        return jdbc.query(
            "select l.id,l.title,s.title section_title,l.type,d.opens_at," + EFFECTIVE_DUE + " due_at,d.due_at course_due from lessons l " +
                "join sections s on s.id=l.section_id left join assessment_deadlines d on d.lesson_id=l.id " +
                "left join deadline_extensions x on x.lesson_id=l.id and x.student_id=? " +
                "where s.course_id=? and l.type in('QUIZ','ASSIGNMENT') order by s.order_index,l.order_index",
            (r, i) -> {
                Instant due = instant(r, "due_at");
                return new Deadline(
                    r.getObject("id", UUID.class),
                    r.getString("title"),
                    r.getString("section_title"),
                    r.getString("type"),
                    instant(r, "opens_at"),
                    due,
                    original(instant(r, "course_due"), due)
                );
            },
            reader,
            course
        );
    }

    @Transactional
    public Deadline setDeadline(UUID course, UUID lesson, DeadlineInput input, AuthenticatedUser user) {
        requireCourse(course);
        if (!editor(course, user)) throw new UnauthorizedException(
            "Bu kursun tarihlerini düzenleme yetkiniz yok"
        );
        var types = jdbc.queryForList(
            "select l.type from lessons l join sections s on s.id=l.section_id where l.id=? and s.course_id=?",
            String.class,
            lesson,
            course
        );
        if (types.isEmpty()) throw new CourseNotFoundException(
            "Ders bu kursta yayımlanmış değil. Tarih, ders yayımlandıktan sonra ayarlanabilir."
        );
        if (!Set.of("QUIZ", "ASSIGNMENT").contains(types.getFirst())) throw new IllegalArgumentException(
            "Tarih yalnızca test ve ödev derslerine eklenebilir"
        );
        Instant opens = input == null ? null : input.opensAt();
        Instant due = input == null ? null : input.dueAt();
        for (var value : Arrays.asList(opens, due))
            if (value != null && (value.isBefore(EARLIEST) || value.isAfter(LATEST)))
                throw new IllegalArgumentException("Tarih geçerli bir aralıkta değil");
        if (opens != null && due != null && !opens.isBefore(due)) throw new IllegalArgumentException(
            "Açılış tarihi son tarihten önce olmalı"
        );
        if (opens == null && due == null) jdbc.update(
            "delete from assessment_deadlines where lesson_id=?",
            lesson
        );
        else jdbc.update(
            "insert into assessment_deadlines(lesson_id,course_id,opens_at,due_at,updated_by) values(?,?,?,?,?) " +
                "on conflict(lesson_id) do update set opens_at=excluded.opens_at,due_at=excluded.due_at," +
                "updated_by=excluded.updated_by,updated_at=now()",
            lesson,
            course,
            param(opens),
            param(due),
            user.id()
        );
        return courseDeadlines(course, user)
            .stream()
            .filter(d -> d.lessonId().equals(lesson))
            .findFirst()
            .orElseThrow();
    }

    // ---------------------------------------------------------------- student plan

    private Map<UUID, UUID> learnableCourses(UUID student) {
        EnrollmentClient.LearnableCourses result;
        try {
            result = enrollments.learnableCourses(student);
        } catch (RestClientException e) {
            throw new ResponseStatusException(
                HttpStatus.SERVICE_UNAVAILABLE,
                "Kayıt bilgilerine şu anda ulaşılamıyor"
            );
        }
        if (result == null || !result.success() || result.data() == null) throw new ResponseStatusException(
            HttpStatus.SERVICE_UNAVAILABLE,
            "Kayıt bilgilerine şu anda ulaşılamıyor"
        );
        var map = new LinkedHashMap<UUID, UUID>();
        for (var c : result.data()) map.put(c.courseId(), c.enrollmentId());
        return map;
    }

    /**
     * Every quiz and assignment in the courses the student can learn in, with its state:
     * COMPLETED (quiz passed or assignment accepted), SUBMITTED (waiting for the instructor),
     * CHANGES_REQUESTED, NOT_OPEN, OVERDUE or OPEN.
     */
    @Transactional(readOnly = true)
    public List<PlanItem> plan(AuthenticatedUser user) {
        var courses = learnableCourses(user.id());
        if (courses.isEmpty()) return List.of();
        Instant now = now();
        var ids = courses.keySet().toArray(UUID[]::new);
        return jdbc.query(
            con -> {
                var ps = con.prepareStatement(
                    "select c.id course_id,c.title course_title,l.id lesson_id,l.title lesson_title,l.type," +
                        "d.opens_at," + EFFECTIVE_DUE + " due_at,d.due_at course_due,a.status,a.score asg_score,a.submitted_at," +
                        "(select max(q.score) from quiz_attempts q where q.lesson_id=l.id and q.student_id=?) best," +
                        "exists(select 1 from quiz_attempts q where q.lesson_id=l.id and q.student_id=? and q.passed) passed " +
                        "from lessons l join sections s on s.id=l.section_id join courses c on c.id=s.course_id " +
                        "left join assessment_deadlines d on d.lesson_id=l.id " +
                        "left join deadline_extensions x on x.lesson_id=l.id and x.student_id=? " +
                        "left join assignment_submissions a on a.lesson_id=l.id and a.student_id=? " +
                        "where c.id = any(?) and l.type in('QUIZ','ASSIGNMENT') " +
                        "order by 7 nulls last,c.title,s.order_index,l.order_index"
                );
                ps.setObject(1, user.id());
                ps.setObject(2, user.id());
                ps.setObject(3, user.id());
                ps.setObject(4, user.id());
                ps.setArray(5, con.createArrayOf("uuid", ids));
                return ps;
            },
            (r, i) -> {
                Instant opens = instant(r, "opens_at");
                Instant due = instant(r, "due_at");
                Instant submitted = utc(r, "submitted_at");
                boolean quiz = "QUIZ".equals(r.getString("type"));
                String status = r.getString("status");
                Double score = quiz
                    ? (Double) r.getObject("best")
                    : r.getObject("asg_score") == null ? null : r.getInt("asg_score") * 1.0;
                String state;
                if (quiz ? r.getBoolean("passed") : "ACCEPTED".equals(status)) state = "COMPLETED";
                else if (!quiz && "SUBMITTED".equals(status)) state = "SUBMITTED";
                else if (!quiz && "CHANGES_REQUESTED".equals(status)) state = "CHANGES_REQUESTED";
                else if (opens != null && now.isBefore(opens)) state = "NOT_OPEN";
                else if (due != null && now.isAfter(due)) state = "OVERDUE";
                else state = "OPEN";
                UUID course = r.getObject("course_id", UUID.class);
                return new PlanItem(
                    course,
                    r.getString("course_title"),
                    courses.get(course),
                    r.getObject("lesson_id", UUID.class),
                    r.getString("lesson_title"),
                    r.getString("type"),
                    opens,
                    due,
                    state,
                    score,
                    submitted,
                    !quiz && submitted != null && due != null && submitted.isAfter(due),
                    original(instant(r, "course_due"), due)
                );
            }
        );
    }

    // ---------------------------------------------------------------- grade book

    private Integer passingScore(String definition) {
        if (definition == null) return null;
        try {
            return json.readTree(definition).path("passingScore").asInt(70);
        } catch (RuntimeException e) {
            return null;
        }
    }

    @Transactional(readOnly = true)
    public GradeBook grades(AuthenticatedUser user, UUID courseFilter) {
        String courseClause = courseFilter == null ? "" : " and c.id=?";
        List<Object> quizArgs = new ArrayList<>(List.of(user.id()));
        if (courseFilter != null) quizArgs.add(courseFilter);
        var quizzes = jdbc.query(
            "select c.id course_id,c.title course_title,l.id lesson_id,l.title lesson_title,lq.definition," +
                "count(*) attempts,max(q.score) best,bool_or(q.passed) passed,max(q.created_at) last_at," +
                "(array_agg(q.score order by q.created_at desc))[1] last_score," +
                "(array_agg(q.enrollment_id order by q.created_at desc))[1] enrollment_id " +
                "from quiz_attempts q join lessons l on l.id=q.lesson_id join sections s on s.id=l.section_id " +
                "join courses c on c.id=s.course_id left join lesson_quizzes lq on lq.lesson_id=l.id " +
                "where q.student_id=?" +
                courseClause +
                " group by c.id,c.title,l.id,l.title,lq.definition,s.order_index,l.order_index " +
                "order by c.title,s.order_index,l.order_index",
            (r, i) ->
                new QuizGrade(
                    r.getObject("course_id", UUID.class),
                    r.getString("course_title"),
                    r.getObject("enrollment_id", UUID.class),
                    r.getObject("lesson_id", UUID.class),
                    r.getString("lesson_title"),
                    r.getInt("attempts"),
                    r.getDouble("best"),
                    r.getDouble("last_score"),
                    r.getBoolean("passed"),
                    passingScore(r.getString("definition")),
                    utc(r, "last_at")
                ),
            quizArgs.toArray()
        );
        var assignments = jdbc.query(
            "select c.id course_id,c.title course_title,l.id lesson_id,l.title lesson_title,a.enrollment_id," +
                "a.status,a.score,a.feedback,a.submitted_at,a.graded_at," + EFFECTIVE_DUE + " due_at,d.due_at course_due " +
                "from assignment_submissions a join lessons l on l.id=a.lesson_id join sections s on s.id=l.section_id " +
                "join courses c on c.id=s.course_id left join assessment_deadlines d on d.lesson_id=l.id " +
                "left join deadline_extensions x on x.lesson_id=l.id and x.student_id=a.student_id " +
                "where a.student_id=?" +
                courseClause +
                " order by c.title,s.order_index,l.order_index",
            (r, i) -> {
                Instant submitted = utc(r, "submitted_at");
                Instant due = instant(r, "due_at");
                return new AssignmentGrade(
                    r.getObject("course_id", UUID.class),
                    r.getString("course_title"),
                    r.getObject("enrollment_id", UUID.class),
                    r.getObject("lesson_id", UUID.class),
                    r.getString("lesson_title"),
                    r.getString("status"),
                    r.getObject("score", Integer.class),
                    // Feedback belongs to an evaluation: never show a stale one on a resubmission.
                    "SUBMITTED".equals(r.getString("status")) ? null : r.getString("feedback"),
                    submitted,
                    utc(r, "graded_at"),
                    due,
                    submitted != null && due != null && submitted.isAfter(due),
                    original(instant(r, "course_due"), due)
                );
            },
            quizArgs.toArray()
        );
        var titles = new LinkedHashMap<UUID, String>();
        quizzes.forEach(q -> titles.putIfAbsent(q.courseId(), q.courseTitle()));
        assignments.forEach(a -> titles.putIfAbsent(a.courseId(), a.courseTitle()));
        var perCourse = titles
            .entrySet()
            .stream()
            .map(e ->
                summarize(
                    e.getKey(),
                    e.getValue(),
                    quizzes.stream().filter(q -> q.courseId().equals(e.getKey())).toList(),
                    assignments.stream().filter(a -> a.courseId().equals(e.getKey())).toList()
                )
            )
            .sorted(Comparator.comparing(Summary::courseTitle, String.CASE_INSENSITIVE_ORDER))
            .toList();
        return new GradeBook(summarize(null, null, quizzes, assignments), perCourse, quizzes, assignments);
    }

    static Summary summarize(
        UUID course,
        String title,
        List<QuizGrade> quizzes,
        List<AssignmentGrade> assignments
    ) {
        var quizAverage = quizzes.stream().mapToDouble(QuizGrade::bestScore).average();
        var scored = assignments
            .stream()
            .filter(a -> !"SUBMITTED".equals(a.status()) && a.score() != null)
            .mapToInt(AssignmentGrade::score)
            .average();
        return new Summary(
            course,
            title,
            quizzes.size(),
            (int) quizzes.stream().filter(QuizGrade::passed).count(),
            quizAverage.isPresent() ? Math.round(quizAverage.getAsDouble() * 10) / 10.0 : null,
            assignments.size(),
            (int) assignments.stream().filter(a -> "ACCEPTED".equals(a.status())).count(),
            (int) assignments.stream().filter(a -> "SUBMITTED".equals(a.status())).count(),
            (int) assignments.stream().filter(a -> "CHANGES_REQUESTED".equals(a.status())).count(),
            scored.isPresent() ? Math.round(scored.getAsDouble() * 10) / 10.0 : null
        );
    }

    // ---------------------------------------------------------------- grading queue

    private static final String QUEUE_FROM =
        "from assignment_submissions a join lessons l on l.id=a.lesson_id join sections s on s.id=l.section_id " +
        "join courses c on c.id=s.course_id left join assessment_deadlines d on d.lesson_id=l.id " +
        "left join deadline_extensions x on x.lesson_id=l.id and x.student_id=a.student_id " +
        "where c.instructor_id=?";

    private QueueItem queueItem(ResultSet r, int row) throws SQLException {
        Instant submitted = utc(r, "submitted_at");
        Instant due = instant(r, "due_at");
        String content = r.getString("content");
        return new QueueItem(
            r.getObject("id", UUID.class),
            r.getObject("course_id", UUID.class),
            r.getString("course_title"),
            r.getObject("lesson_id", UUID.class),
            r.getString("lesson_title"),
            r.getObject("student_id", UUID.class),
            r.getString("student_name"),
            r.getString("status"),
            r.getObject("score", Integer.class),
            content == null ? "" : content.length() > 240 ? content.substring(0, 240) + "…" : content,
            submitted,
            utc(r, "graded_at"),
            due,
            submitted != null && due != null && submitted.isAfter(due),
            r.getInt("revision"),
            original(instant(r, "course_due"), due)
        );
    }

    @Transactional(readOnly = true)
    public Page<QueueItem> queue(
        AuthenticatedUser user,
        String status,
        UUID course,
        boolean newestFirst,
        Pageable pageable
    ) {
        var where = new StringBuilder();
        List<Object> args = new ArrayList<>(List.of(user.id()));
        if (status != null && !status.isBlank() && !"ALL".equalsIgnoreCase(status)) {
            if (!Set.of("SUBMITTED", "CHANGES_REQUESTED", "ACCEPTED").contains(status)) throw new IllegalArgumentException(
                "Geçersiz durum filtresi"
            );
            where.append(" and a.status=?");
            args.add(status);
        }
        if (course != null) {
            where.append(" and c.id=?");
            args.add(course);
        }
        long total = jdbc.queryForObject("select count(*) " + QUEUE_FROM + where, Long.class, args.toArray());
        var page = new ArrayList<>(args);
        page.add(pageable.getPageSize());
        page.add(pageable.getOffset());
        var rows = jdbc.query(
            "select a.id,a.lesson_id,a.student_id,a.student_name,a.status,a.score,a.content,a.submitted_at," +
                "a.graded_at,a.revision,c.id course_id,c.title course_title,l.title lesson_title," + EFFECTIVE_DUE + " due_at,d.due_at course_due " +
                QUEUE_FROM +
                where +
                " order by a.submitted_at " +
                (newestFirst ? "desc" : "asc") +
                ",a.id limit ? offset ?",
            this::queueItem,
            page.toArray()
        );
        return new PageImpl<>(rows, pageable, total);
    }

    @Transactional(readOnly = true)
    public QueueSummary queueSummary(AuthenticatedUser user) {
        var counts = jdbc.queryForMap(
            "select count(*) filter(where a.status='SUBMITTED') waiting," +
                "count(*) filter(where a.status='CHANGES_REQUESTED') changes," +
                "count(*) filter(where a.status='ACCEPTED') accepted " +
                QUEUE_FROM,
            user.id()
        );
        var courses = jdbc.query(
            "select c.id,c.title,count(a.id) filter(where a.status='SUBMITTED') waiting from courses c " +
                "join sections s on s.course_id=c.id join lessons l on l.section_id=s.id and l.type='ASSIGNMENT' " +
                "left join assignment_submissions a on a.lesson_id=l.id where c.instructor_id=? " +
                "group by c.id,c.title order by waiting desc,c.title limit 200",
            (r, i) -> new QueueCourse(r.getObject("id", UUID.class), r.getString("title"), r.getLong("waiting")),
            user.id()
        );
        return new QueueSummary(
            ((Number) counts.get("waiting")).longValue(),
            ((Number) counts.get("changes")).longValue(),
            ((Number) counts.get("accepted")).longValue(),
            courses
        );
    }

    @Transactional(readOnly = true)
    public QueueDetail queueDetail(AuthenticatedUser user, UUID submission) {
        var rows = jdbc.query(
            "select a.*,c.id course_id,c.title course_title,l.title lesson_title," + EFFECTIVE_DUE + " due_at,d.due_at course_due " +
                QUEUE_FROM +
                " and a.id=?",
            (r, i) ->
                new QueueDetail(
                    queueItem(r, i),
                    r.getString("content"),
                    r.getString("attachment_url"),
                    r.getString("feedback"),
                    List.of()
                ),
            user.id(),
            submission
        );
        // Not found and not yours look the same, so submission ids cannot be probed.
        if (rows.isEmpty()) throw new CourseNotFoundException("Teslim bulunamadı");
        var detail = rows.getFirst();
        var history = jdbc.queryForList(
            "select id,content,attachment_url,status,score,feedback,created_at from assignment_revisions " +
                "where submission_id=? order by created_at desc limit 20",
            submission
        );
        return new QueueDetail(detail.item(), detail.content(), detail.attachmentUrl(), detail.feedback(), history);
    }
}
