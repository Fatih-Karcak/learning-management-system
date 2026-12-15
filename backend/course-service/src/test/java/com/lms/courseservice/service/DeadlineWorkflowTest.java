package com.lms.courseservice.service;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import com.lms.courseservice.client.EnrollmentClient;
import com.lms.courseservice.exception.UnauthorizedException;
import com.lms.courseservice.security.AuthenticatedUser;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;

/** Reminder timing, extension rules and CSV safety. */
class DeadlineWorkflowTest {

    static final Duration DAY = Duration.ofHours(24);
    final DeadlineReminderService.Rules assignment = new DeadlineReminderService.Rules(
        Duration.ofHours(48),
        Duration.ofHours(2),
        true
    );
    final DeadlineReminderService.Rules quiz = new DeadlineReminderService.Rules(
        Duration.ofHours(24),
        Duration.ofHours(1),
        false
    );
    final Instant now = Instant.parse("2026-12-15T10:00:00Z");

    DeadlineReminderService.Stage stage(Instant due, boolean isQuiz, String status, boolean passed) {
        return DeadlineReminderService.stage(
            now,
            null,
            due,
            isQuiz,
            status,
            passed,
            isQuiz ? quiz : assignment,
            DAY
        );
    }

    @Test
    void assignmentRemindersFollowTheConfiguredLeadTimes() {
        assertNull(stage(now.plus(Duration.ofHours(72)), false, null, false), "too early");
        assertEquals(DeadlineReminderService.Stage.DUE_SOON, stage(now.plus(Duration.ofHours(30)), false, null, false));
        assertEquals(DeadlineReminderService.Stage.FINAL, stage(now.plus(Duration.ofMinutes(90)), false, null, false));
        assertEquals(DeadlineReminderService.Stage.OVERDUE, stage(now.minus(Duration.ofHours(3)), false, null, false));
        assertNull(stage(now.minus(Duration.ofHours(30)), false, null, false), "overdue only once, shortly after");
    }

    @Test
    void finishedWorkGetsNoReminder() {
        var soon = now.plus(Duration.ofHours(1));
        assertNull(stage(soon, false, "SUBMITTED", false));
        assertNull(stage(soon, false, "ACCEPTED", false));
        assertEquals(
            DeadlineReminderService.Stage.FINAL,
            stage(soon, false, "CHANGES_REQUESTED", false),
            "work sent back still needs a resubmission"
        );
        assertNull(stage(now.minus(Duration.ofHours(1)), false, "CHANGES_REQUESTED", false), "no overdue after a hand-in");
        assertNull(stage(soon, true, null, true), "passed quiz");
    }

    @Test
    void quizzesUseTheirOwnTimingAndHaveNoOverdueNotice() {
        assertNull(stage(now.plus(Duration.ofHours(30)), true, null, false));
        assertEquals(DeadlineReminderService.Stage.DUE_SOON, stage(now.plus(Duration.ofHours(20)), true, null, false));
        assertEquals(DeadlineReminderService.Stage.FINAL, stage(now.plus(Duration.ofMinutes(30)), true, null, false));
        assertNull(stage(now.minus(Duration.ofMinutes(5)), true, null, false));
    }

    @Test
    void assessmentsThatAreNotOpenYetGetNoReminder() {
        assertNull(
            DeadlineReminderService.stage(
                now,
                now.plus(Duration.ofHours(1)),
                now.plus(Duration.ofHours(5)),
                false,
                null,
                false,
                assignment,
                DAY
            )
        );
    }

    @Test
    void reminderIdsAreDeterministicSoRetriesCannotDuplicate() {
        var target = new DeadlineReminderService.Target(
            UUID.randomUUID(),
            UUID.randomUUID(),
            "Ödev 1",
            "Python",
            false,
            null,
            now.plus(Duration.ofHours(1))
        );
        var student = new EnrollmentClient.CourseStudent(UUID.randomUUID(), UUID.randomUUID(), null);
        var a = DeadlineReminderService.notice(target, student, DeadlineReminderService.Stage.FINAL, target.due());
        var b = DeadlineReminderService.notice(target, student, DeadlineReminderService.Stage.FINAL, target.due());
        assertEquals(a.id(), b.id());
        assertEquals("DEADLINE_FINAL", a.kind());
        assertEquals(target.due().toString(), a.params().get("dueAt"));
        var moved = DeadlineReminderService.notice(
            target,
            student,
            DeadlineReminderService.Stage.FINAL,
            target.due().plus(DAY)
        );
        assertNotEquals(a.id(), moved.id(), "a moved deadline is a new reminder");
    }

    // ------------------------------------------------------------ extensions

    final JdbcTemplate jdbc = mock(JdbcTemplate.class);
    final CourseAuthoringAccess authoring = mock(CourseAuthoringAccess.class);
    final EnrollmentClient enrollments = mock(EnrollmentClient.class);
    final DeadlineExtensionService extensions = new DeadlineExtensionService(
        jdbc,
        authoring,
        enrollments,
        mock(PlatformEvents.class)
    );
    final UUID course = UUID.randomUUID(), lesson = UUID.randomUUID(), studentId = UUID.randomUUID();
    final AuthenticatedUser instructor = new AuthenticatedUser(UUID.randomUUID(), "Ayşe", "INSTRUCTOR");

    @SuppressWarnings("unchecked")
    private void courseDeadline(Instant due) {
        when(jdbc.queryForObject(anyString(), eq(Integer.class), eq(course))).thenReturn(1);
        when(
            jdbc.query(
                contains("for update of d"),
                any(org.springframework.jdbc.core.RowMapper.class),
                eq(lesson),
                eq(course)
            )
        ).thenReturn(due == null ? List.of() : List.<Object[]>of(new Object[] { due, "Ödev" }));
    }

    @Test
    void onlyCourseEditorsCanGrantExtensions() {
        courseDeadline(now);
        when(authoring.canEdit(course, instructor.id())).thenReturn(false);
        assertThrows(
            UnauthorizedException.class,
            () ->
                extensions.grant(
                    course,
                    lesson,
                    studentId,
                    new DeadlineExtensionService.ExtensionInput(now.plus(DAY), "Sağlık raporu"),
                    instructor
                )
        );
        verify(jdbc, never()).update(contains("deadline_extensions"), any(Object[].class));
    }

    @Test
    void extensionMustBeLaterThanTheCourseDeadlineAndNeedsOne() {
        when(authoring.canEdit(course, instructor.id())).thenReturn(true);
        courseDeadline(null);
        assertThrows(
            IllegalArgumentException.class,
            () ->
                extensions.grant(
                    course,
                    lesson,
                    studentId,
                    new DeadlineExtensionService.ExtensionInput(now.plus(DAY), "x"),
                    instructor
                )
        );
        courseDeadline(now);
        var error = assertThrows(
            IllegalArgumentException.class,
            () ->
                extensions.grant(
                    course,
                    lesson,
                    studentId,
                    new DeadlineExtensionService.ExtensionInput(now.minusSeconds(60), "x"),
                    instructor
                )
        );
        assertTrue(error.getMessage().contains("sonra"));
    }

    @Test
    void extensionIsOnlyForEnrolledStudents() {
        when(authoring.canEdit(course, instructor.id())).thenReturn(true);
        courseDeadline(now);
        when(enrollments.courseStudent(course, studentId)).thenReturn(new EnrollmentClient.OneStudent(true, null));
        var error = assertThrows(
            IllegalArgumentException.class,
            () ->
                extensions.grant(
                    course,
                    lesson,
                    studentId,
                    new DeadlineExtensionService.ExtensionInput(now.plus(DAY), "Sağlık raporu"),
                    instructor
                )
        );
        assertTrue(error.getMessage().contains("kayıtlı değil"));
    }

    @Test
    void effectiveDueDateNeverShortensTheCourseDeadline() {
        assertTrue(AssessmentPlanService.EFFECTIVE_DUE.contains("greatest(d.due_at,x.due_at)"));
        assertTrue(AssessmentPlanService.EFFECTIVE_DUE.contains("when d.due_at is null then null"));
        assertNull(AssessmentPlanService.original(now, now), "no extension, no original date");
        assertEquals(now, AssessmentPlanService.original(now, now.plus(DAY)));
    }

    // ------------------------------------------------------------ CSV

    @Test
    void csvCellsAreQuotedAndFormulaSafe() {
        assertEquals("\"Çağrı \"\"Şen\"\"\"", GradeExportService.cell("Çağrı \"Şen\""));
        assertEquals("\"'=HYPERLINK(\"\"x\"\")\"", GradeExportService.cell("=HYPERLINK(\"x\")"));
        assertEquals("\"'+1\"", GradeExportService.cell("+1"));
        assertEquals("\"'-2\"", GradeExportService.cell("-2"));
        assertEquals("\"'@SUM\"", GradeExportService.cell("@SUM"));
        assertEquals("\"a\nb\"", GradeExportService.cell("a\r\nb"));
        assertEquals("", GradeExportService.cell(null));
        assertEquals("", GradeExportService.number(null), "ungraded stays blank, not 0");
        assertEquals("0", GradeExportService.number(0));
        assertEquals("87.5", GradeExportService.number(87.5));
    }

    @Test
    void exportOfSomeoneElsesCourseLooksLikeNotFound() {
        var service = new GradeExportService(jdbc, enrollments);
        when(jdbc.query(contains("from lessons l"), any(org.springframework.jdbc.core.RowMapper.class), any(Object[].class)))
            .thenReturn(List.of());
        when(jdbc.queryForObject(contains("instructor_id=?"), eq(Boolean.class), any(), any())).thenReturn(false);
        assertThrows(
            com.lms.courseservice.exception.CourseNotFoundException.class,
            () -> service.export(instructor, course, null, "tr")
        );
        verifyNoInteractions(enrollments);
    }
}
