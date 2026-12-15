package com.lms.courseservice.service;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

import com.lms.courseservice.client.EnrollmentClient;
import com.lms.courseservice.domain.entity.*;
import com.lms.courseservice.domain.enums.LessonType;
import com.lms.courseservice.exception.UnauthorizedException;
import com.lms.courseservice.repository.LessonRepository;
import com.lms.courseservice.security.AuthenticatedUser;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import tools.jackson.databind.ObjectMapper;

class AssessmentTest {

    final LessonRepository lessons = mock(LessonRepository.class);
    final CourseAccessPolicy access = mock(CourseAccessPolicy.class);
    final EnrollmentClient enrollments = mock(EnrollmentClient.class);
    final JdbcTemplate jdbc = mock(JdbcTemplate.class);
    final ObjectMapper json = new ObjectMapper();
    final AssessmentService service = new AssessmentService(
        lessons,
        access,
        enrollments,
        jdbc,
        json,
        mock(PlatformEvents.class),
        mock(com.lms.courseservice.client.ContentClient.class)
    );
    final UUID courseId = UUID.randomUUID(),
        lessonId = UUID.randomUUID(),
        questionId = UUID.randomUUID(),
        enrollmentId = UUID.randomUUID();
    final AuthenticatedUser student = new AuthenticatedUser(UUID.randomUUID(), "Student", "STUDENT");
    final Course course = Course.builder().id(courseId).instructorId(UUID.randomUUID()).build();
    final Section section = Section.builder().id(UUID.randomUUID()).course(course).build();
    final Lesson lesson = Lesson.builder().id(lessonId).section(section).type(LessonType.QUIZ).build();

    AssessmentTest() {
        when(lessons.findById(lessonId)).thenReturn(Optional.of(lesson));
        var quiz = new AssessmentService.Quiz(
            70,
            List.of(
                new AssessmentService.Question(
                    questionId,
                    "Question",
                    List.of("Right", "Wrong"),
                    0,
                    "Private explanation"
                )
            )
        );
        when(jdbc.queryForList(anyString(), eq(String.class), eq(lessonId))).thenReturn(
            List.of(json.writeValueAsString(quiz))
        );
        when(enrollments.verify(enrollmentId, courseId, student.id())).thenReturn(
            new EnrollmentClient.Result(true, true)
        );
        when(enrollments.complete(enrollmentId, lessonId, section.getId(), student.id())).thenReturn(
            new EnrollmentClient.Completion(true, "ok")
        );
    }

    @Test
    void studentPayloadNeverContainsAnswerKeyOrPrivateExplanation() {
        String payload = json.writeValueAsString(service.view(courseId, lessonId, student));
        assertFalse(payload.contains("correctOption"));
        assertFalse(payload.contains("explanation"));
        assertFalse(payload.contains("Private"));
    }

    @Test
    void passingAttemptUsesServerGradeAndCompletesVerifiedLesson() {
        var result = service.attempt(
            courseId,
            lessonId,
            new AssessmentService.AttemptInput(
                enrollmentId,
                List.of(new AssessmentService.Answer(questionId, 0))
            ),
            student
        );
        assertEquals(100.0, result.score());
        assertTrue(result.passed());
        verify(enrollments).complete(enrollmentId, lessonId, section.getId(), student.id());
    }

    @Test
    void failingAttemptDoesNotMarkLessonComplete() {
        var result = service.attempt(
            courseId,
            lessonId,
            new AssessmentService.AttemptInput(
                enrollmentId,
                List.of(new AssessmentService.Answer(questionId, 1))
            ),
            student
        );
        assertFalse(result.passed());
        assertEquals(0.0, result.score());
        verify(enrollments, never()).complete(any(), any(), any(), any());
    }

    @Test
    void foreignEnrollmentAndInventedQuestionAreRejected() {
        when(enrollments.verify(enrollmentId, courseId, student.id())).thenReturn(
            new EnrollmentClient.Result(true, false)
        );
        assertThrows(UnauthorizedException.class, () ->
            service.attempt(
                courseId,
                lessonId,
                new AssessmentService.AttemptInput(
                    enrollmentId,
                    List.of(new AssessmentService.Answer(questionId, 0))
                ),
                student
            )
        );
        when(enrollments.verify(enrollmentId, courseId, student.id())).thenReturn(
            new EnrollmentClient.Result(true, true)
        );
        assertThrows(IllegalArgumentException.class, () ->
            service.attempt(
                courseId,
                lessonId,
                new AssessmentService.AttemptInput(
                    enrollmentId,
                    List.of(new AssessmentService.Answer(UUID.randomUUID(), 0))
                ),
                student
            )
        );
        verify(enrollments, never()).complete(any(), any(), any(), any());
    }

    @Test
    void unrelatedInstructorCannotReadOrWriteAnswerKeys() {
        var stranger = new AuthenticatedUser(UUID.randomUUID(), "Teacher", "INSTRUCTOR");
        assertThrows(UnauthorizedException.class, () -> service.manage(courseId, lessonId, stranger));
        assertThrows(UnauthorizedException.class, () ->
            service.save(courseId, lessonId, new AssessmentService.Quiz(70, List.of()), stranger)
        );
    }

    @Test
    void olderQuizRequestsDefaultToNonRandomizedUnlimitedAttempts() {
        var quiz = json.readValue("{\"passingScore\":70,\"questions\":[]}", AssessmentService.Quiz.class);
        assertFalse(quiz.randomize());
        assertNull(quiz.maxAttempts());
        assertNull(quiz.timeLimitSeconds());
    }

    @Test
    void quizDeadlineUsesUtcEvenWhenServerRunsInIstanbul() {
        var old = TimeZone.getDefault();
        try {
            TimeZone.setDefault(TimeZone.getTimeZone("Europe/Istanbul"));
            var quiz = new AssessmentService.Quiz(
                70,
                List.of(
                    new AssessmentService.Question(
                        questionId,
                        "Question",
                        List.of("Right", "Wrong"),
                        0,
                        "Explanation"
                    )
                ),
                null,
                30,
                null,
                false
            );
            when(jdbc.queryForList(anyString(), eq(String.class), eq(lessonId))).thenReturn(
                List.of(json.writeValueAsString(quiz))
            );
            var started = service.start(
                courseId,
                lessonId,
                new AssessmentService.StartInput(enrollmentId),
                student
            );
            long seconds = java.time.Duration.between(
                java.time.Instant.now(),
                started.expiresAt()
            ).getSeconds();
            assertTrue(
                seconds >= 28 && seconds <= 30,
                "Deadline must be about 30 seconds away rather than three hours"
            );
        } finally {
            TimeZone.setDefault(old);
        }
    }

    private void window(java.time.Instant opens, java.time.Instant due) {
        when(
            jdbc.query(
                org.mockito.ArgumentMatchers.contains("assessment_deadlines"),
                org.mockito.ArgumentMatchers.<org.springframework.jdbc.core.RowMapper<java.time.Instant[]>>any(),
                eq(student.id()),
                eq(lessonId)
            )
        ).thenReturn(List.<java.time.Instant[]>of(new java.time.Instant[] { opens, due }));
    }

    private AssessmentService.AttemptInput rightAnswer() {
        return new AssessmentService.AttemptInput(
            enrollmentId,
            List.of(new AssessmentService.Answer(questionId, 0))
        );
    }

    @Test
    void quizCannotBeTakenAfterItsDueDate() {
        window(null, java.time.Instant.now().minusSeconds(60));
        var error = assertThrows(IllegalStateException.class, () ->
            service.attempt(courseId, lessonId, rightAnswer(), student)
        );
        assertTrue(error.getMessage().contains("son tarihi"));
    }

    @Test
    void quizCannotBeStartedBeforeItOpens() {
        window(java.time.Instant.now().plusSeconds(3600), null);
        assertThrows(IllegalStateException.class, () ->
            service.start(courseId, lessonId, new AssessmentService.StartInput(enrollmentId), student)
        );
    }

    @Test
    void quizInsideItsWindowCanBeTaken() {
        window(java.time.Instant.now().minusSeconds(60), java.time.Instant.now().plusSeconds(3600));
        assertTrue(service.attempt(courseId, lessonId, rightAnswer(), student).passed());
    }

    @Test
    void quizSessionNeverOutlivesTheDueDate() {
        var due = java.time.Instant.now().plusSeconds(120);
        window(null, due);
        var started = service.start(
            courseId,
            lessonId,
            new AssessmentService.StartInput(enrollmentId),
            student
        );
        assertFalse(started.expiresAt().isAfter(due.plusSeconds(1)), "expiry is capped at the due date");
    }

    @Test
    void ungradedAssignmentsAreNeverAveragedAsZero() {
        var waiting = new AssessmentPlanService.AssignmentGrade(
            courseId, "C", enrollmentId, lessonId, "L", "SUBMITTED", null, null,
            java.time.Instant.now(), null, null, false, null
        );
        var acceptedWithoutScore = new AssessmentPlanService.AssignmentGrade(
            courseId, "C", enrollmentId, UUID.randomUUID(), "L2", "ACCEPTED", null, "ok",
            java.time.Instant.now(), java.time.Instant.now(), null, false, null
        );
        var summary = AssessmentPlanService.summarize(null, null, List.of(), List.of(waiting, acceptedWithoutScore));
        assertNull(summary.assignmentAverage(), "no score yet means no average, not 0");
        assertNull(summary.quizAverage());
        assertEquals(1, summary.assignmentsAwaiting());
        assertEquals(1, summary.assignmentsAccepted());
        var scored = new AssessmentPlanService.AssignmentGrade(
            courseId, "C", enrollmentId, UUID.randomUUID(), "L3", "ACCEPTED", 80, null,
            java.time.Instant.now(), java.time.Instant.now(), null, false, null
        );
        assertEquals(80.0, AssessmentPlanService.summarize(null, null, List.of(), List.of(waiting, scored)).assignmentAverage());
    }
}
