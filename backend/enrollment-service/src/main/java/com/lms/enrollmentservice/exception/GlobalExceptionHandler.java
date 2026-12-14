package com.lms.enrollmentservice.exception;

import com.lms.enrollmentservice.dto.response.ApiResponse;

import lombok.extern.slf4j.Slf4j;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.*;

@Slf4j
@RestControllerAdvice
public class GlobalExceptionHandler {

    @ExceptionHandler(LmsException.class)
    public ResponseEntity<ApiResponse<Void>> handleLms(
            LmsException ex) {

        HttpStatus status = switch (ex) {
            case EnrollmentNotFoundException ignored ->
                    HttpStatus.NOT_FOUND;
            case StorageException ignored ->
                    HttpStatus.BAD_GATEWAY;
            default -> throw new IllegalStateException("Unexpected value: " + ex);
        };

        return ResponseEntity.status(status)
                .body(
                        ApiResponse.error(ex.getMessage())
                );
    }

    @ExceptionHandler(IllegalArgumentException.class)
    public ResponseEntity<ApiResponse<Void>> handleBadRequest(
            IllegalArgumentException ex) {

        return ResponseEntity.badRequest()
                .body(
                        ApiResponse.error(ex.getMessage())
                );
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<ApiResponse<Void>> handleValidation(
            MethodArgumentNotValidException ex) {

        // Field messages are shown to the user, so name what is wrong instead of a generic text.
        var messages = new java.util.TreeSet<String>();
        ex.getBindingResult().getAllErrors().forEach(error -> {
            // Only messages written for users; default templates may be in the server's language.
            if (error.getDefaultMessage() != null && isCustomMessage(error)) messages.add(error.getDefaultMessage());
        });
        return ResponseEntity.badRequest()
                .body(ApiResponse.error(messages.isEmpty() ? "İstek alanları geçersiz" : String.join(" ", messages)));
    }

    private static boolean isCustomMessage(org.springframework.validation.ObjectError error) {
        try {
            var violation = error.unwrap(jakarta.validation.ConstraintViolation.class);
            return !violation.getMessageTemplate().startsWith("{");
        } catch (IllegalArgumentException ex) {
            return false;
        }
    }

    @ExceptionHandler(org.springframework.web.server.ResponseStatusException.class)
    public ResponseEntity<ApiResponse<Void>> handleStatus(org.springframework.web.server.ResponseStatusException ex) {
        return ResponseEntity.status(ex.getStatusCode()).body(ApiResponse.error(ex.getReason()));
    }
    @ExceptionHandler(org.springframework.security.access.AccessDeniedException.class)
    public ResponseEntity<ApiResponse<Void>> handleDenied(Exception ex) {return ResponseEntity.status(403).body(ApiResponse.error("Erişim yetkiniz yok"));}

    @ExceptionHandler(Exception.class)
    public ResponseEntity<ApiResponse<Void>> handleUnexpected(
            Exception ex) {

        log.error("Beklenmeyen sunucu hatası", ex);

        return ResponseEntity.status(
                        HttpStatus.INTERNAL_SERVER_ERROR
                )
                .body(
                        ApiResponse.error(
                                "Sunucu hatası oluştu"
                        )
                );
    }
}
