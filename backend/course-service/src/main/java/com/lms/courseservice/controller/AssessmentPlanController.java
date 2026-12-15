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
    private final com.lms.courseservice.service.DeadlineExtensionService extensions;

    @GetMapping("/{courseId}/extensions")
    public ApiResponse<List<com.lms.courseservice.service.DeadlineExtensionService.Extension>> extensions(
        @PathVariable UUID courseId,
        @RequestParam(required = false) UUID lessonId,
        @AuthenticationPrincipal AuthenticatedUser user
    ) {
        return ApiResponse.success(extensions.list(courseId, lessonId, user), "Başarılı");
    }

    @PutMapping("/{courseId}/lessons/{lessonId}/extensions/{studentId}")
    public ApiResponse<com.lms.courseservice.service.DeadlineExtensionService.Extension> grantExtension(
        @PathVariable UUID courseId,
        @PathVariable UUID lessonId,
        @PathVariable UUID studentId,
        @jakarta.validation.Valid @RequestBody com.lms.courseservice.service.DeadlineExtensionService.ExtensionInput input,
        @AuthenticationPrincipal AuthenticatedUser user
    ) {
        return ApiResponse.success(extensions.grant(courseId, lessonId, studentId, input, user), "Süre uzatıldı");
    }

    @DeleteMapping("/{courseId}/lessons/{lessonId}/extensions/{studentId}")
    public ApiResponse<Void> revokeExtension(
        @PathVariable UUID courseId,
        @PathVariable UUID lessonId,
        @PathVariable UUID studentId,
        @AuthenticationPrincipal AuthenticatedUser user
    ) {
        extensions.revoke(courseId, lessonId, studentId, user);
        return ApiResponse.success(null, "Uzatma kaldırıldı");
    }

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

    private final com.lms.courseservice.service.GradeExportService exports;

    /** CSV of grades in the instructor's own courses; filter by course and/or assessment. */
    @GetMapping("/assessments/grading/export")
    @PreAuthorize("hasAnyRole('INSTRUCTOR','ADMIN')")
    public org.springframework.http.ResponseEntity<byte[]> export(
        @RequestParam(required = false) UUID courseId,
        @RequestParam(required = false) UUID lessonId,
        @RequestParam(required = false, defaultValue = "tr") String lang,
        @AuthenticationPrincipal AuthenticatedUser user
    ) {
        var body = exports.export(user, courseId, lessonId, lang);
        String name = "grades-" + java.time.LocalDate.now(java.time.ZoneOffset.UTC) + ".csv";
        return org.springframework.http.ResponseEntity.ok()
            .header(org.springframework.http.HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"" + name + "\"")
            .header(org.springframework.http.HttpHeaders.CACHE_CONTROL, "no-store")
            .header("X-Content-Type-Options", "nosniff")
            .contentType(org.springframework.http.MediaType.parseMediaType("text/csv; charset=UTF-8"))
            .body(body);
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
