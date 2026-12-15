package com.lms.enrollmentservice.exception;

import com.lms.enrollmentservice.dto.response.ApiResponse;
import jakarta.validation.ConstraintViolation;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeSet;
import org.springframework.core.MethodParameter;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageConverter;
import org.springframework.http.server.ServerHttpRequest;
import org.springframework.http.server.ServerHttpResponse;
import org.springframework.http.server.ServletServerHttpResponse;
import org.springframework.validation.FieldError;
import org.springframework.validation.ObjectError;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.HandlerMethodValidationException;
import org.springframework.web.servlet.mvc.method.annotation.ResponseBodyAdvice;

/**
 * Gives every error response the same shape: {@code success=false}, a stable {@code code}, a
 * readable {@code message} and, for validation errors, {@code fields} with the rule each field
 * broke, so clients can explain it in the user's language. Internal messages never leave the
 * service.
 */
@RestControllerAdvice
@Order(Ordered.HIGHEST_PRECEDENCE)
public class ApiErrorAdvice implements ResponseBodyAdvice<Object> {

    static final String GENERIC_SERVER_ERROR = "Sunucu hatası oluştu";
    private static final String PARAMETERS = "parameters";

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<ApiResponse<Void>> invalidBody(MethodArgumentNotValidException ex) {
        return validation(ex.getBindingResult().getAllErrors());
    }

    @ExceptionHandler(HandlerMethodValidationException.class)
    public ResponseEntity<ApiResponse<Void>> invalidParameters(HandlerMethodValidationException ex) {
        List<ObjectError> errors = new ArrayList<>();
        ex.getParameterValidationResults().forEach(result -> result.getResolvableErrors().forEach(error -> {
            String name = result.getMethodParameter().getParameterName();
            errors.add(new FieldError(PARAMETERS, name == null ? "value" : name, null, false,
                error.getCodes(), error.getArguments(), error.getDefaultMessage()));
        }));
        return validation(errors);
    }

    /**
     * Requests the service has no route or method for are the client's mistake: 404/405/415/400
     * with a code, not a logged 500.
     */
    @ExceptionHandler({
        org.springframework.web.servlet.resource.NoResourceFoundException.class,
        org.springframework.web.servlet.NoHandlerFoundException.class,
        org.springframework.web.HttpRequestMethodNotSupportedException.class,
        org.springframework.web.HttpMediaTypeNotSupportedException.class,
        org.springframework.web.bind.MissingServletRequestParameterException.class,
        org.springframework.web.bind.MissingPathVariableException.class,
        org.springframework.http.converter.HttpMessageNotReadableException.class,
    })
    public ResponseEntity<ApiResponse<Void>> unroutable(Exception ex) {
        HttpStatus status;
        String code;
        String message;
        if (ex instanceof org.springframework.web.servlet.resource.NoResourceFoundException ||
            ex instanceof org.springframework.web.servlet.NoHandlerFoundException) {
            status = HttpStatus.NOT_FOUND;
            code = "NOT_FOUND";
            message = "Kaynak bulunamadı";
        } else if (ex instanceof org.springframework.web.HttpRequestMethodNotSupportedException) {
            status = HttpStatus.METHOD_NOT_ALLOWED;
            code = "METHOD_NOT_ALLOWED";
            message = "Bu işlem bu adreste desteklenmiyor";
        } else if (ex instanceof org.springframework.web.HttpMediaTypeNotSupportedException) {
            status = HttpStatus.UNSUPPORTED_MEDIA_TYPE;
            code = "UNSUPPORTED_MEDIA_TYPE";
            message = "İstek biçimi desteklenmiyor";
        } else {
            status = HttpStatus.BAD_REQUEST;
            code = "BAD_REQUEST";
            message = "İstek geçersiz";
        }
        return ResponseEntity.status(status).body(ApiResponse.<Void>builder()
            .success(false).message(message).code(code).timestamp(java.time.LocalDateTime.now()).build());
    }

    private ResponseEntity<ApiResponse<Void>> validation(List<? extends ObjectError> errors) {
        var fields = new ArrayList<Map<String, Object>>();
        var messages = new TreeSet<String>();
        for (ObjectError error : errors) {
            var field = new LinkedHashMap<String, Object>();
            field.put("field", error instanceof FieldError f ? f.getField() : error.getObjectName());
            String[] codes = error.getCodes();
            field.put("rule", codes == null || codes.length == 0 ? "Invalid" : codes[codes.length - 1]);
            try {
                var attributes = error.unwrap(ConstraintViolation.class).getConstraintDescriptor().getAttributes();
                for (String limit : List.of("min", "max"))
                    if (attributes.get(limit) instanceof Number n) field.put(limit, n);
                if (attributes.get("value") instanceof Number n)
                    field.put(String.valueOf(field.get("rule")).contains("Max") ? "max" : "min", n);
                if (attributes.get("value") instanceof String s) {
                    try {
                        field.put(String.valueOf(field.get("rule")).contains("Max") ? "max" : "min", Double.valueOf(s));
                    } catch (NumberFormatException ignored) {
                        // Not a numeric limit.
                    }
                }
                var violation = error.unwrap(ConstraintViolation.class);
                // Messages written for users; default templates may be in the server's language.
                if (!violation.getMessageTemplate().startsWith("{") && error.getDefaultMessage() != null)
                    messages.add(error.getDefaultMessage());
            } catch (IllegalArgumentException ignored) {
                // Not a bean validation error: only the rule is known.
            }
            fields.add(field);
        }
        return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(ApiResponse.<Void>builder()
            .success(false)
            .code("VALIDATION_FAILED")
            .message(messages.isEmpty() ? "Validasyon hatası" : String.join(" ", messages))
            .fields(fields)
            .timestamp(java.time.LocalDateTime.now())
            .build());
    }

    @Override
    public boolean supports(MethodParameter returnType, Class<? extends HttpMessageConverter<?>> converterType) {
        return true;
    }

    @Override
    public Object beforeBodyWrite(Object body, MethodParameter returnType, MediaType contentType,
                                  Class<? extends HttpMessageConverter<?>> converterType,
                                  ServerHttpRequest request, ServerHttpResponse response) {
        if (body instanceof ApiResponse<?> api && !api.isSuccess() && api.getCode() == null) {
            int status = response instanceof ServletServerHttpResponse servlet
                ? servlet.getServletResponse().getStatus()
                : 400;
            String code = ErrorCatalog.codeFor(api.getMessage());
            if (ErrorCatalog.INTERNAL.equals(code) || (code == null && status >= 500)) {
                api.setMessage(GENERIC_SERVER_ERROR);
                code = status >= 500 ? ErrorCatalog.forStatus(status) : "SERVER_ERROR";
            }
            api.setCode(code == null ? ErrorCatalog.forStatus(status) : code);
        }
        return body;
    }
}
