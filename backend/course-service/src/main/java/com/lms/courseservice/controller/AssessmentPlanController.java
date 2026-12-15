package com.lms.courseservice.controller;

import com.lms.courseservice.dto.response.ApiResponse;
import com.lms.courseservice.security.AuthenticatedUser;
import com.lms.courseservice.service.AssessmentPlanService;
import java.util.*;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.*;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/courses")
@PreAuthorize("isAuthenticated()")
@RequiredArgsConstructor
public class AssessmentPlanController {

    private final AssessmentPlanService service;

    @GetMapping("/{courseId}/deadlines")
    public ApiResponse<List<AssessmentPlanService.Deadline>> deadlines(
        @PathVariable UUID courseId,
        @AuthenticationPrincipal AuthenticatedUser user
    ) {
        return ApiResponse.success(service.courseDeadlines(courseId, user), "Başarılı");
    }

    @PutMapping("/{courseId}/lessons/{lessonId}/deadline")
    public ApiResponse<AssessmentPlanService.Deadline> setDeadline(
        @PathVariable UUID courseId,
        @PathVariable UUID lessonId,
        @RequestBody AssessmentPlanService.DeadlineInput input,
        @AuthenticationPrincipal AuthenticatedUser user
    ) {
        return ApiResponse.success(service.setDeadline(courseId, lessonId, input, user), "Tarihler kaydedildi");
    }

    @GetMapping("/assessments/my/plan")
    public ApiResponse<List<AssessmentPlanService.PlanItem>> plan(
        @AuthenticationPrincipal AuthenticatedUser user
    ) {
        return ApiResponse.success(service.plan(user), "Başarılı");
    }

    @GetMapping("/assessments/my/grades")
    public ApiResponse<AssessmentPlanService.GradeBook> grades(
        @RequestParam(required = false) UUID courseId,
        @AuthenticationPrincipal AuthenticatedUser user
    ) {
        return ApiResponse.success(service.grades(user, courseId), "Başarılı");
    }

    @GetMapping("/assessments/grading")
    @PreAuthorize("hasAnyRole('INSTRUCTOR','ADMIN')")
    public ApiResponse<Page<AssessmentPlanService.QueueItem>> queue(
        @RequestParam(required = false, defaultValue = "SUBMITTED") String status,
        @RequestParam(required = false) UUID courseId,
        @RequestParam(required = false, defaultValue = "oldest") String sort,
        @RequestParam(defaultValue = "0") int page,
        @RequestParam(defaultValue = "20") int size,
        @AuthenticationPrincipal AuthenticatedUser user
    ) {
        var pageable = PageRequest.of(Math.max(0, page), Math.min(50, Math.max(1, size)));
        return ApiResponse.success(
            service.queue(user, status, courseId, "newest".equals(sort), pageable),
            "Başarılı"
        );
    }

    @GetMapping("/assessments/grading/summary")
    @PreAuthorize("hasAnyRole('INSTRUCTOR','ADMIN')")
    public ApiResponse<AssessmentPlanService.QueueSummary> queueSummary(
        @AuthenticationPrincipal AuthenticatedUser user
    ) {
        return ApiResponse.success(service.queueSummary(user), "Başarılı");
    }

    @GetMapping("/assessments/grading/{submissionId}")
    @PreAuthorize("hasAnyRole('INSTRUCTOR','ADMIN')")
    public ApiResponse<AssessmentPlanService.QueueDetail> queueDetail(
        @PathVariable UUID submissionId,
        @AuthenticationPrincipal AuthenticatedUser user
    ) {
        return ApiResponse.success(service.queueDetail(user, submissionId), "Başarılı");
    }
}
