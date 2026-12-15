package com.lms.courseservice.service;

import com.lms.courseservice.client.EnrollmentClient;
import com.lms.courseservice.exception.CourseNotFoundException;
import com.lms.courseservice.security.AuthenticatedUser;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.*;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowCallbackHandler;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/**
 * Grade export as CSV for the instructor who owns the courses (the same scope as the grading
 * queue). One row per student and assessment, including students who have not handed anything in,
 * so a blank grade with status NOT_SUBMITTED or SUBMITTED (waiting for grading) can never be read
 * as a zero. No e-mail addresses are exported. Cells that a spreadsheet would run as a formula
 * are neutralised.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class GradeExportService {

    static final int MAX_ROWS = 100_000;

    private final JdbcTemplate jdbc;
    private final EnrollmentClient enrollments;

    record Lesson(UUID id, UUID course, String courseTitle, String title, String type, Instant due) {}

    record Row(
        UUID student,
        String name,
        String course,
        String assessment,
        String type,
        Instant submittedAt,
        Number grade,
        String status,
        boolean late,
        Instant due,
        String feedback
    ) {}

    private static final Map<String, List<String>> HEADERS = Map.of(
        "tr",
        List.of(
            "Öğrenci ID",
            "Öğrenci",
            "Kurs",
            "Değerlendirme",
            "Tür",
            "Teslim tarihi (UTC)",
            "Not",
            "Durum",
            "Geç teslim",
            "Son tarih (UTC)",
            "Geri bildirim"
        ),
        "en",
        List.of(
            "Student ID",
            "Student",
            "Course",
            "Assessment",
            "Type",
            "Submitted at (UTC)",
            "Grade",
            "Status",
            "Late",
            "Due (UTC)",
            "Feedback"
        )
    );

    private static final Map<String, Map<String, String>> WORDS = Map.of(
        "tr",
        Map.ofEntries(
            Map.entry("QUIZ", "Test"),
            Map.entry("ASSIGNMENT", "Ödev"),
            Map.entry("NOT_SUBMITTED", "Teslim edilmedi"),
            Map.entry("NOT_ATTEMPTED", "Girilmedi"),
            Map.entry("SUBMITTED", "Değerlendirme bekliyor"),
            Map.entry("CHANGES_REQUESTED", "Düzeltme istendi"),
            Map.entry("ACCEPTED", "Kabul edildi"),
            Map.entry("PASSED", "Geçti"),
            Map.entry("FAILED", "Geçemedi"),
            Map.entry("yes", "Evet"),
            Map.entry("no", "Hayır")
        ),
        "en",
        Map.ofEntries(
            Map.entry("QUIZ", "Quiz"),
            Map.entry("ASSIGNMENT", "Assignment"),
            Map.entry("NOT_SUBMITTED", "Not submitted"),
            Map.entry("NOT_ATTEMPTED", "Not attempted"),
            Map.entry("SUBMITTED", "Awaiting grading"),
            Map.entry("CHANGES_REQUESTED", "Changes requested"),
            Map.entry("ACCEPTED", "Accepted"),
            Map.entry("PASSED", "Passed"),
            Map.entry("FAILED", "Failed"),
            Map.entry("yes", "Yes"),
            Map.entry("no", "No")
        )
    );

    /** One CSV cell: quoted, quotes doubled, and formula triggers made inert. */
    static String cell(Object value) {
        if (value == null) return "";
        String text = value.toString().replace("\r\n", "\n").replace('\r', '\n');
        if (!text.isEmpty() && "=+-@\t".indexOf(text.charAt(0)) >= 0) text = "'" + text;
        return "\"" + text.replace("\"", "\"\"") + "\"";
    }

    static String number(Number value) {
        if (value == null) return "";
        double v = value.doubleValue();
        return v == Math.rint(v) ? Long.toString((long) v) : String.format(Locale.ROOT, "%.1f", v);
    }

    @Transactional(readOnly = true)
    public byte[] export(AuthenticatedUser user, UUID courseFilter, UUID lessonFilter, String language) {
        String lang = "en".equals(language) ? "en" : "tr";
        var rows = rows(user, courseFilter, lessonFilter);
        var words = WORDS.get(lang);
        var out = new StringBuilder(64 + rows.size() * 120);
        out.append('﻿');
        out.append(String.join(",", HEADERS.get(lang).stream().map(GradeExportService::cell).toList())).append("\r\n");
        for (var r : rows) {
            out
                .append(cell(r.student()))
                .append(',')
                .append(cell(r.name()))
                .append(',')
                .append(cell(r.course()))
                .append(',')
                .append(cell(r.assessment()))
                .append(',')
                .append(cell(words.get(r.type())))
                .append(',')
                .append(cell(r.submittedAt()))
                .append(',')
                .append(number(r.grade()))
                .append(',')
                .append(cell(words.getOrDefault(r.status(), r.status())))
                .append(',')
                .append(cell(r.submittedAt() == null ? "" : words.get(r.late() ? "yes" : "no")))
                .append(',')
                .append(cell(r.due()))
                .append(',')
                .append(cell(r.feedback()))
                .append("\r\n");
        }
        log.info("Grade export by {}: {} rows", user.id(), rows.size());
        return out.toString().getBytes(StandardCharsets.UTF_8);
    }

    List<Row> rows(AuthenticatedUser user, UUID courseFilter, UUID lessonFilter) {
        var lessons = jdbc.query(
            "select l.id,l.title,l.type,c.id course_id,c.title course_title,d.due_at from lessons l " +
                "join sections s on s.id=l.section_id join courses c on c.id=s.course_id " +
                "left join assessment_deadlines d on d.lesson_id=l.id " +
                "where c.instructor_id=? and l.type in('QUIZ','ASSIGNMENT') and (?::uuid is null or c.id=?) " +
                "and (?::uuid is null or l.id=?) order by c.title,s.order_index,l.order_index",
            (r, i) ->
                new Lesson(
                    r.getObject("id", UUID.class),
                    r.getObject("course_id", UUID.class),
                    r.getString("course_title"),
                    r.getString("title"),
                    r.getString("type"),
                    AssessmentPlanService.instant(r, "due_at")
                ),
            user.id(),
            courseFilter,
            courseFilter,
            lessonFilter,
            lessonFilter
        );
        // A course or assessment that is not yours looks exactly like one that does not exist.
        if (lessons.isEmpty() && (courseFilter != null || lessonFilter != null)) {
            if (lessonFilter != null) throw new CourseNotFoundException("Değerlendirme bulunamadı");
            boolean owned = Boolean.TRUE.equals(
                jdbc.queryForObject(
                    "select exists(select 1 from courses where id=? and instructor_id=?)",
                    Boolean.class,
                    courseFilter,
                    user.id()
                )
            );
            if (!owned) throw new CourseNotFoundException("Kurs bulunamadı");
            return List.of();
        }
        if (lessons.isEmpty()) return List.of();
        var lessonIds = lessons.stream().map(Lesson::id).toArray(UUID[]::new);

        // Who is in each course, with names (one batched lookup per 500 students).
        Map<UUID, LinkedHashMap<UUID, String>> roster = new HashMap<>();
        for (var course : lessons.stream().map(Lesson::course).distinct().toList()) {
            var students = new LinkedHashMap<UUID, String>();
            UUID after = null;
            while (true) {
                EnrollmentClient.CourseStudents page;
                try {
                    page = enrollments.courseStudents(course, after, 500, true);
                } catch (RuntimeException e) {
                    throw new ResponseStatusException(
                        HttpStatus.SERVICE_UNAVAILABLE,
                        "Kayıt bilgilerine şu anda ulaşılamıyor"
                    );
                }
                if (page == null || !page.success() || page.data() == null) throw new ResponseStatusException(
                    HttpStatus.SERVICE_UNAVAILABLE,
                    "Kayıt bilgilerine şu anda ulaşılamıyor"
                );
                for (var s : page.data()) students.put(s.studentId(), s.name());
                if (page.data().size() < 500) break;
                after = page.data().getLast().studentId();
                if (students.size() > MAX_ROWS) break;
            }
            roster.put(course, students);
        }

        Map<String, Map<String, Object>> assignments = new HashMap<>();
        Map<UUID, Set<UUID>> submitters = new HashMap<>();
        jdbc.query(
            con -> {
                var ps = con.prepareStatement(
                    "select lesson_id,student_id,student_name,status,score,feedback,submitted_at " +
                        "from assignment_submissions where lesson_id = any(?)"
                );
                ps.setArray(1, con.createArrayOf("uuid", lessonIds));
                return ps;
            },
            (RowCallbackHandler) r -> {
                var lesson = r.getObject("lesson_id", UUID.class);
                var student = r.getObject("student_id", UUID.class);
                var row = new HashMap<String, Object>();
                row.put("name", r.getString("student_name"));
                row.put("status", r.getString("status"));
                row.put("score", r.getObject("score", Integer.class));
                row.put("feedback", "SUBMITTED".equals(r.getString("status")) ? null : r.getString("feedback"));
                row.put("submitted", AssessmentPlanService.utc(r, "submitted_at"));
                assignments.put(lesson + ":" + student, row);
                submitters.computeIfAbsent(lesson, k -> new LinkedHashSet<>()).add(student);
            }
        );
        Map<String, Map<String, Object>> quizzes = new HashMap<>();
        jdbc.query(
            con -> {
                var ps = con.prepareStatement(
                    "select lesson_id,student_id,max(score) best,bool_or(passed) passed,max(created_at) last_at " +
                        "from quiz_attempts where lesson_id = any(?) group by lesson_id,student_id"
                );
                ps.setArray(1, con.createArrayOf("uuid", lessonIds));
                return ps;
            },
            (RowCallbackHandler) r -> {
                var row = new HashMap<String, Object>();
                row.put("best", r.getDouble("best"));
                row.put("passed", r.getBoolean("passed"));
                row.put("submitted", AssessmentPlanService.utc(r, "last_at"));
                var lesson = r.getObject("lesson_id", UUID.class);
                var student = r.getObject("student_id", UUID.class);
                quizzes.put(lesson + ":" + student, row);
                submitters.computeIfAbsent(lesson, k -> new LinkedHashSet<>()).add(student);
            }
        );
        Map<String, Instant> extensions = new HashMap<>();
        jdbc.query(
            con -> {
                var ps = con.prepareStatement(
                    "select lesson_id,student_id,due_at from deadline_extensions where lesson_id = any(?)"
                );
                ps.setArray(1, con.createArrayOf("uuid", lessonIds));
                return ps;
            },
            (RowCallbackHandler) r ->
                extensions.put(
                    r.getObject("lesson_id", UUID.class) + ":" + r.getObject("student_id", UUID.class),
                    AssessmentPlanService.instant(r, "due_at")
                )
        );

        var result = new ArrayList<Row>();
        for (var lesson : lessons) {
            var students = new LinkedHashMap<>(roster.getOrDefault(lesson.course(), new LinkedHashMap<>()));
            // Work handed in by someone who has since left the course is still part of the record.
            for (var s : submitters.getOrDefault(lesson.id(), Set.of())) students.putIfAbsent(s, null);
            for (var entry : students.entrySet()) {
                if (result.size() >= MAX_ROWS) throw new IllegalArgumentException(
                    "Dışa aktarma çok büyük; lütfen kurs veya değerlendirme seçin"
                );
                String key = lesson.id() + ":" + entry.getKey();
                Instant due = lesson.due();
                var extension = extensions.get(key);
                if (due != null && extension != null && extension.isAfter(due)) due = extension;
                String name = entry.getValue();
                if ("QUIZ".equals(lesson.type())) {
                    var q = quizzes.get(key);
                    Instant at = q == null ? null : (Instant) q.get("submitted");
                    result.add(
                        new Row(
                            entry.getKey(),
                            name,
                            lesson.courseTitle(),
                            lesson.title(),
                            "QUIZ",
                            at,
                            q == null ? null : (Double) q.get("best"),
                            q == null ? "NOT_ATTEMPTED" : Boolean.TRUE.equals(q.get("passed")) ? "PASSED" : "FAILED",
                            false,
                            due,
                            null
                        )
                    );
                } else {
                    var a = assignments.get(key);
                    Instant at = a == null ? null : (Instant) a.get("submitted");
                    if (name == null && a != null) name = (String) a.get("name");
                    String status = a == null ? "NOT_SUBMITTED" : (String) a.get("status");
                    result.add(
                        new Row(
                            entry.getKey(),
                            name,
                            lesson.courseTitle(),
                            lesson.title(),
                            "ASSIGNMENT",
                            at,
                            // A score only counts once the work is evaluated: waiting work is blank, never 0.
                            a == null || "SUBMITTED".equals(status) ? null : (Integer) a.get("score"),
                            status,
                            at != null && due != null && at.isAfter(due),
                            due,
                            a == null ? null : (String) a.get("feedback")
                        )
                    );
                }
            }
        }
        return result;
    }
}
