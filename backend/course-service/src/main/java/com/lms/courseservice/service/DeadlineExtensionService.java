package com.lms.courseservice.service;

import com.lms.courseservice.client.EnrollmentClient;
import com.lms.courseservice.exception.CourseNotFoundException;
import com.lms.courseservice.exception.UnauthorizedException;
import com.lms.courseservice.security.AuthenticatedUser;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.*;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.client.RestClientException;
import org.springframework.web.server.ResponseStatusException;

/**
 * Personal deadline extensions. An extension moves one student's due date for one assessment; the
 * course-wide deadline and every other student's date stay as they are. Only people who can edit
 * the course grant, change or revoke extensions, and only for students actively enrolled in it.
 * Quiz availability, assignment late flags, the student plan, grade book, grading queue,
 * reminders and the grade export all read the effective date ({@link AssessmentPlanService#EFFECTIVE_DUE}).
 */
@Service
@RequiredArgsConstructor
public class DeadlineExtensionService {

    private static final Instant LATEST = Instant.parse("2100-01-01T00:00:00Z");

    private final JdbcTemplate jdbc;
    private final CourseAuthoringAccess authoring;
    private final EnrollmentClient enrollments;
    private final PlatformEvents events;

    public record ExtensionInput(@NotNull Instant dueAt, @NotBlank @Size(max = 500) String reason) {}

    public record Extension(
        UUID lessonId,
        String lessonTitle,
        String type,
        UUID studentId,
        String studentName,
        Instant originalDueAt,
        Instant dueAt,
        String reason,
        UUID grantedBy,
        String grantedByName,
        Instant grantedAt
    ) {}

    private void requireEditor(UUID course, AuthenticatedUser user) {
        if (jdbc.queryForObject("select count(*) from courses where id=?", Integer.class, course) == 0)
            throw new CourseNotFoundException("Kurs bulunamadı");
        if (!authoring.canEdit(course, user.id())) throw new UnauthorizedException(
            "Bu kursun tarihlerini düzenleme yetkiniz yok"
        );
    }

    private static final String SELECT =
        "select x.lesson_id,l.title lesson_title,l.type,x.student_id,x.student_name,d.due_at original_due," +
        "x.due_at,x.reason,x.granted_by,x.granted_by_name,x.granted_at from deadline_extensions x " +
        "join assessment_deadlines d on d.lesson_id=x.lesson_id join lessons l on l.id=x.lesson_id ";

    private Extension row(java.sql.ResultSet r, int i) throws java.sql.SQLException {
        return new Extension(
            r.getObject("lesson_id", UUID.class),
            r.getString("lesson_title"),
            r.getString("type"),
            r.getObject("student_id", UUID.class),
            r.getString("student_name"),
            AssessmentPlanService.instant(r, "original_due"),
            AssessmentPlanService.instant(r, "due_at"),
            r.getString("reason"),
            r.getObject("granted_by", UUID.class),
            r.getString("granted_by_name"),
            AssessmentPlanService.instant(r, "granted_at")
        );
    }

    /** Every extension in a course, optionally for one assessment. Editors only. */
    @Transactional(readOnly = true)
    public List<Extension> list(UUID course, UUID lesson, AuthenticatedUser user) {
        requireEditor(course, user);
        return lesson == null
            ? jdbc.query(SELECT + "where x.course_id=? order by l.title,x.student_name limit 1000", this::row, course)
            : jdbc.query(
                  SELECT + "where x.course_id=? and x.lesson_id=? order by x.student_name limit 1000",
                  this::row,
                  course,
                  lesson
              );
    }

    private EnrollmentClient.CourseStudent student(UUID course, UUID student) {
        EnrollmentClient.OneStudent result;
        try {
            result = enrollments.courseStudent(course, student);
        } catch (RestClientException e) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Kayıt bilgilerine şu anda ulaşılamıyor");
        }
        if (result == null || !result.success()) throw new ResponseStatusException(
            HttpStatus.SERVICE_UNAVAILABLE,
            "Kayıt bilgilerine şu anda ulaşılamıyor"
        );
        if (result.data() == null) throw new IllegalArgumentException("Öğrenci bu kursa kayıtlı değil");
        return result.data();
    }

    @Transactional
    public Extension grant(UUID course, UUID lesson, UUID studentId, ExtensionInput input, AuthenticatedUser user) {
        requireEditor(course, user);
        var deadline = jdbc.query(
            "select d.due_at,l.title from assessment_deadlines d join lessons l on l.id=d.lesson_id " +
                "join sections s on s.id=l.section_id where d.lesson_id=? and s.course_id=? for update of d",
            (r, i) -> new Object[] { AssessmentPlanService.instant(r, "due_at"), r.getString("title") },
            lesson,
            course
        );
        if (deadline.isEmpty() || deadline.getFirst()[0] == null) throw new IllegalArgumentException(
            "Uzatma için önce bu değerlendirmeye bir son tarih ekleyin"
        );
        Instant original = (Instant) deadline.getFirst()[0];
        if (input == null || input.dueAt() == null) throw new IllegalArgumentException("Yeni son tarih gerekli");
        if (!input.dueAt().isAfter(original)) throw new IllegalArgumentException(
            "Uzatılmış tarih, kursun son tarihinden sonra olmalı"
        );
        if (input.dueAt().isAfter(LATEST)) throw new IllegalArgumentException("Tarih geçerli bir aralıkta değil");
        String reason = input.reason() == null ? "" : input.reason().trim();
        if (reason.isEmpty() || reason.length() > 500) throw new IllegalArgumentException(
            "Uzatma gerekçesi gerekli (en fazla 500 karakter)"
        );
        var student = student(course, studentId);
        jdbc.update(
            "insert into deadline_extensions(lesson_id,student_id,course_id,due_at,student_name,reason,granted_by,granted_by_name) " +
                "values(?,?,?,?,?,?,?,?) on conflict(lesson_id,student_id) do update set due_at=excluded.due_at," +
                "student_name=excluded.student_name,reason=excluded.reason,granted_by=excluded.granted_by," +
                "granted_by_name=excluded.granted_by_name,granted_at=now()",
            lesson,
            studentId,
            course,
            OffsetDateTime.ofInstant(input.dueAt(), ZoneOffset.UTC),
            student.name(),
            reason,
            user.id(),
            user.displayName()
        );
        var params = new LinkedHashMap<String, Object>();
        params.put("lesson", deadline.getFirst()[1]);
        params.put("dueAt", input.dueAt().toString());
        events.enqueue(
            new com.lms.courseservice.event.PlatformNotice(
                UUID.randomUUID(),
                studentId,
                course,
                "Son tarihiniz uzatıldı",
                deadline.getFirst()[1] + " · " + input.dueAt(),
                "/learn/" + student.enrollmentId() + "?lesson=" + lesson,
                "DEADLINE_EXTENDED",
                null,
                params
            )
        );
        return jdbc.query(SELECT + "where x.lesson_id=? and x.student_id=?", this::row, lesson, studentId).getFirst();
    }

    @Transactional
    public void revoke(UUID course, UUID lesson, UUID student, AuthenticatedUser user) {
        requireEditor(course, user);
        int removed = jdbc.update(
            "delete from deadline_extensions where course_id=? and lesson_id=? and student_id=?",
            course,
            lesson,
            student
        );
        if (removed == 0) throw new CourseNotFoundException("Uzatma bulunamadı");
    }
}
