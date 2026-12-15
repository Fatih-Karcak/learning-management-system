package com.lms.enrollmentservice.controller;


import com.lms.enrollmentservice.dto.response.ApiResponse;
import com.lms.enrollmentservice.service.EnrollmentService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

 // Sadece servisler-arası kullanım — Gateway bu path'i dışa asla açmaz. */

@RestController
@RequestMapping("/api/v1/internal/enrollments")
@RequiredArgsConstructor
public class InternalEnrollmentController {
private final EnrollmentService enrollmentService;
private final com.lms.enrollmentservice.service.LearningManagementService learning;

@GetMapping("/course/{courseId}/students")
public ApiResponse<java.util.List<com.lms.enrollmentservice.service.LearningManagementService.CourseStudent>> courseStudents(
    @PathVariable UUID courseId,
    @RequestParam(required = false) UUID after,
    @RequestParam(defaultValue = "200") int size,
    @RequestParam(defaultValue = "false") boolean names
) {
    return ApiResponse.success(learning.courseStudents(courseId, after, size, names), "Başarılı");
}

@GetMapping("/course/{courseId}/students/{studentId}")
public ApiResponse<com.lms.enrollmentservice.service.LearningManagementService.CourseStudent> courseStudent(
    @PathVariable UUID courseId,
    @PathVariable UUID studentId
) {
    return ApiResponse.success(learning.courseStudent(courseId, studentId), "Başarılı");
}

@GetMapping("/{enrollmentId}/verify")
public ResponseEntity<ApiResponse<Boolean>> verify(@PathVariable UUID enrollmentId,@RequestParam UUID courseId,@RequestParam UUID studentId){
    return ResponseEntity.ok(ApiResponse.success(enrollmentService.verifyEnrollment(enrollmentId,courseId,studentId),"Başarılı"));
}
@GetMapping("/students/{studentId}/courses")
public ResponseEntity<ApiResponse<java.util.List<java.util.Map<String,Object>>>> learnableCourses(@PathVariable UUID studentId){
    return ResponseEntity.ok(ApiResponse.success(enrollmentService.learnableCourses(studentId),"Başarılı"));
}
@GetMapping("/course/{courseId}/check")
public ResponseEntity<ApiResponse<Boolean>> checkEnrollment(@PathVariable UUID courseId,@RequestParam UUID studentId){
    return ResponseEntity.ok(ApiResponse.success(enrollmentService.isEnrolled(studentId,courseId),"başarılı"));

}



}
