package com.lms.courseservice.client;

import java.util.UUID;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.service.annotation.GetExchange;

public interface EnrollmentClient {
    @GetExchange("/api/v1/internal/enrollments/{enrollmentId}/verify")
    Result verify(
        @org.springframework.web.bind.annotation.PathVariable UUID enrollmentId,
        @org.springframework.web.bind.annotation.RequestParam UUID courseId,
        @org.springframework.web.bind.annotation.RequestParam UUID studentId
    );

    @org.springframework.web.service.annotation.PostExchange(
        "/api/v1/internal/progress/{enrollmentId}/lessons/{lessonId}/complete"
    )
    Completion complete(
        @org.springframework.web.bind.annotation.PathVariable UUID enrollmentId,
        @org.springframework.web.bind.annotation.PathVariable UUID lessonId,
        @org.springframework.web.bind.annotation.RequestParam UUID sectionId,
        @org.springframework.web.bind.annotation.RequestParam UUID studentId
    );

    record Completion(boolean success, String message) {}

    @GetExchange("/api/v1/internal/enrollments/course/{courseId}/check")
    Result check(@PathVariable UUID courseId, @RequestParam UUID studentId);

    record Result(boolean success, Boolean data) {}

    @GetExchange("/api/v1/internal/enrollments/students/{studentId}/courses")
    LearnableCourses learnableCourses(@PathVariable UUID studentId);

    record LearnableCourse(UUID enrollmentId, UUID courseId) {}

    record LearnableCourses(boolean success, java.util.List<LearnableCourse> data) {}

    record CourseStudent(UUID studentId, UUID enrollmentId, String name) {}

    record CourseStudents(boolean success, java.util.List<CourseStudent> data) {}

    record OneStudent(boolean success, CourseStudent data) {}

    /** Active students of a course in id order, after the given id (keyset paging). */
    @GetExchange("/api/v1/internal/enrollments/course/{courseId}/students")
    CourseStudents courseStudents(
        @PathVariable UUID courseId,
        @RequestParam(required = false) UUID after,
        @RequestParam int size,
        @RequestParam boolean names
    );

    /** The student with name when actively enrolled in the course, otherwise data is null. */
    @GetExchange("/api/v1/internal/enrollments/course/{courseId}/students/{studentId}")
    OneStudent courseStudent(@PathVariable UUID courseId, @PathVariable UUID studentId);
}
