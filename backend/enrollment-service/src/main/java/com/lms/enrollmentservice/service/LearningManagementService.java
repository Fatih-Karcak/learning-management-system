package com.lms.enrollmentservice.service;

import com.lms.enrollmentservice.client.UserClient;
import com.lms.enrollmentservice.domain.enums.EnrollmentStatus;
import com.lms.enrollmentservice.dto.response.*;
import com.lms.enrollmentservice.event.CourseEnrolledEvent;
import com.lms.enrollmentservice.exception.EnrollmentNotFoundException;
import com.lms.enrollmentservice.mapper.EnrollmentMapper;
import com.lms.enrollmentservice.repository.EnrollmentRepository;
import jakarta.validation.constraints.*;
import java.math.BigDecimal;
import java.util.*;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.*;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
@RequiredArgsConstructor
public class LearningManagementService {

    private final EnrollmentRepository enrollments;
    private final EnrollmentMapper mapper;
    private final CourseCatalogService catalog;
    private final UserClient users;
    private final OutboxService outbox;
    private final JdbcTemplate jdbc;

    public record Grant(
        @NotNull UUID courseId,
        @NotNull UUID studentId,
        @NotBlank @Size(max = 1000) String reason
    ) {}

    public record RosterRow(EnrollmentResponse enrollment, String studentName, String email) {}

    @Transactional
    public EnrollmentResponse enrollFree(UUID courseId, UUID student) {
        var course = catalog.requireCourse(courseId);
        BigDecimal price = course.discountPrice() != null ? course.discountPrice() : course.price();
        if (price == null || price.signum() != 0) throw new ResponseStatusException(
            HttpStatus.CONFLICT,
            "Bu kurs ücretsiz değil"
        );
        return create(course, student, null, null);
    }

    @Transactional
    public EnrollmentResponse grant(Grant request, UUID admin) {
        var user = users.getUserById(request.studentId());
        if (
            user == null ||
            !user.success() ||
            user.data() == null ||
            !request.studentId().equals(user.data().id())
        ) throw new IllegalArgumentException("Öğrenci bulunamadı");
        return create(
            catalog.requireCourse(request.courseId()),
            request.studentId(),
            admin,
            request.reason()
        );
    }

    private EnrollmentResponse create(CourseSummaryResponse course, UUID student, UUID admin, String reason) {
        if (
            !"PUBLISHED".equals(course.status()) || course.totalLessons() == 0
        ) throw new ResponseStatusException(
            HttpStatus.CONFLICT,
            "Yalnızca yayındaki ve ders içeren kursa kayıt yapılabilir"
        );
        if (student.equals(course.instructorId())) throw new IllegalArgumentException(
            "Kendi kursunuza öğrenci olarak kaydolamazsınız"
        );
        UUID proposed = UUID.randomUUID();
        var inserted = jdbc.queryForList(
            "insert into enrollments(id,student_id,course_id,course_title,course_thumbnail_url,instructor_name,price_paid,status,total_lessons,completed_lessons,progress_percentage) " +
                "values(?,?,?,?,?,?,0,'ACTIVE',?,0,0) on conflict(student_id,course_id) do nothing returning id",
            proposed,
            student,
            course.id(),
            course.title(),
            course.thumbnailUrl(),
            course.instructorName(),
            course.totalLessons()
        );
        var enrollment = enrollments
            .findByStudentIdAndCourseId(student, course.id())
            .orElseThrow(() -> new IllegalStateException("Kayıt oluşturulamadı"));
        if (
            enrollment.getStatus() != EnrollmentStatus.ACTIVE &&
            enrollment.getStatus() != EnrollmentStatus.COMPLETED
        ) throw new ResponseStatusException(
            HttpStatus.CONFLICT,
            "Mevcut kayıt aktif değil; yöneticiyle iletişim kurun"
        );
        if (!inserted.isEmpty()) {
            var event = new CourseEnrolledEvent(
                enrollment.getId(),
                student,
                course.id(),
                null,
                course.title()
            );
            outbox.enqueue("course-enrolled", course.id().toString(), event);
            outbox.enqueue("enrollment-created", enrollment.getId().toString(), event);
            if (admin != null) jdbc.update(
                "insert into enrollment_admin_audit(id,actor_id,enrollment_id,action,reason) values(?,?,?,'GRANT',?)",
                UUID.randomUUID(),
                admin,
                enrollment.getId(),
                reason
            );
        }
        return mapper.toResponse(enrollment);
    }

    public Map<String, Object> summary(UUID student) {
        if (student == null) return jdbc.queryForMap(
            "select count(*) as total,count(*) filter(where status='ACTIVE') as active,count(*) filter(where status='COMPLETED') as completed,coalesce(avg(progress_percentage),0) as average_progress from enrollments"
        );
        return jdbc.queryForMap(
            "select count(*) as total,count(*) filter(where status='ACTIVE') as active,count(*) filter(where status='COMPLETED') as completed,coalesce(avg(progress_percentage),0) as average_progress,coalesce(sum(completed_lessons),0) as completed_lessons from enrollments where student_id=?",
            student
        );
    }

    @Transactional(readOnly = true)
    public Page<RosterRow> roster(UUID courseId, UUID instructor, boolean admin, Pageable pageable) {
        var course = catalog.requireCourse(courseId);
        if (!admin && !instructor.equals(course.instructorId())) throw new ResponseStatusException(
            HttpStatus.FORBIDDEN,
            "Kurs öğrencilerine erişim yetkiniz yok"
        );
        var page = enrollments.findByCourseId(courseId, pageable);
        // One user-service call per page instead of one per student.
        var people = people(page.getContent().stream().map(e -> e.getStudentId()).toList());
        return page.map(e -> {
            var person = people.get(e.getStudentId());
            return new RosterRow(
                mapper.toResponse(e),
                person == null ? "Öğrenci" : person.name(),
                person == null || person.email() == null ? "" : person.email()
            );
        });
    }

    /** Names and e-mails for a page of students; an empty map when user-service is unreachable. */
    Map<UUID, UserClient.Person> people(List<UUID> ids) {
        var distinct = ids.stream().distinct().toList();
        var people = new HashMap<UUID, UserClient.Person>();
        for (int from = 0; from < distinct.size(); from += 500) try {
            var result = users.names(distinct.subList(from, Math.min(distinct.size(), from + 500)));
            if (result != null && result.data() != null) people.putAll(result.data());
        } catch (RuntimeException e) {
            // Names are display data: the list still works without them.
        }
        return people;
    }

    /** A student with an active or completed enrollment in a course, for other services. */
    public record CourseStudent(UUID studentId, UUID enrollmentId, String name) {}

    /**
     * Active students of a course in student id order, paged by keyset ({@code after}) so a
     * long-running job can resume from the last id it handled. Names are resolved only on request.
     */
    @Transactional(readOnly = true)
    public List<CourseStudent> courseStudents(UUID courseId, UUID after, int size, boolean withNames) {
        int limit = Math.max(1, Math.min(500, size));
        var rows = jdbc.query(
            "select student_id,id from enrollments where course_id=? and status in('ACTIVE','COMPLETED') " +
                "and student_id>? order by student_id limit ?",
            (r, i) -> new UUID[] { r.getObject("student_id", UUID.class), r.getObject("id", UUID.class) },
            courseId,
            after == null ? new UUID(0, 0) : after,
            limit
        );
        Map<UUID, UserClient.Person> people = withNames
            ? people(rows.stream().map(r -> r[0]).toList())
            : Map.of();
        return rows
            .stream()
            .map(r -> {
                var person = people.get(r[0]);
                return new CourseStudent(r[0], r[1], person == null ? null : person.name());
            })
            .toList();
    }

    /** One student of a course with name, or null when they are not actively enrolled. */
    @Transactional(readOnly = true)
    public CourseStudent courseStudent(UUID courseId, UUID studentId) {
        var rows = jdbc.queryForList(
            "select id from enrollments where course_id=? and student_id=? and status in('ACTIVE','COMPLETED') limit 1",
            UUID.class,
            courseId,
            studentId
        );
        if (rows.isEmpty()) return null;
        var person = people(List.of(studentId)).get(studentId);
        return new CourseStudent(studentId, rows.getFirst(), person == null ? null : person.name());
    }

    @Transactional
    public void revoke(UUID id, String reason, UUID admin) {
        if (reason == null || reason.isBlank() || reason.length() > 1000) throw new IllegalArgumentException(
            "İptal gerekçesi gerekli"
        );
        var enrollment = enrollments
            .findByIdForUpdate(id)
            .orElseThrow(() -> new EnrollmentNotFoundException("Kayıt bulunamadı"));
        // Financial enrollments must use their existing refund workflow.
        if (enrollment.getPaymentId() != null) throw new ResponseStatusException(
            HttpStatus.CONFLICT,
            "Ödemeli kaydın erişimi ödeme/iade akışından yönetilir"
        );
        enrollment.setStatus(EnrollmentStatus.CANCELLED);
        jdbc.update(
            "insert into enrollment_admin_audit(id,actor_id,enrollment_id,action,reason) values(?,?,?,'REVOKE',?)",
            UUID.randomUUID(),
            admin,
            id,
            reason
        );
    }
}
