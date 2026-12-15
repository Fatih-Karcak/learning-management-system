package com.lms.paymentservice.exception;

import static org.junit.jupiter.api.Assertions.*;

import com.lms.paymentservice.dto.response.ApiResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.http.server.ServletServerHttpResponse;

class ErrorCatalogTest {

    private static final Pattern THROWN = Pattern.compile(
        "(?:new\\s+[\\w.]+(?:Exception|Error)\\s*\\(\\s*(?:HttpStatus\\.\\w+\\s*,\\s*)?|ApiResponse\\.(?:<[^>]*>)?error\\s*\\(\\s*)\"((?:[^\"\\\\]|\\\\.)*)\"");

    @Test
    void everyMessageThisServiceSendsHasAStableCode() throws Exception {
        var missing = new ArrayList<String>();
        try (var files = Files.walk(Path.of("src/main/java"))) {
            for (Path file : files.filter(f -> f.toString().endsWith(".java")).toList()) {
                var matcher = THROWN.matcher(Files.readString(file));
                while (matcher.find()) {
                    String message = matcher.group(1);
                    if (message.chars().anyMatch(Character::isLetter) && ErrorCatalog.codeFor(message) == null)
                        missing.add(file.getFileName() + ": " + message);
                }
            }
        }
        assertTrue(missing.isEmpty(), "Messages without an error code: " + missing);
    }

    @Test
    void internalDetailsAreReplacedAndCodesAdded() {
        var advice = new ApiErrorAdvice();
        var internal = ApiResponse.<Void>error("Password authentication disabled");
        write(advice, internal, 500);
        assertEquals("SERVER_ERROR", internal.getCode());
        assertEquals(ApiErrorAdvice.GENERIC_SERVER_ERROR, internal.getMessage());

        var unknown = ApiResponse.<Void>error("Bilinmeyen bir sorun");
        write(advice, unknown, 404);
        assertEquals("NOT_FOUND", unknown.getCode());
        assertEquals("Bilinmeyen bir sorun", unknown.getMessage());

        var known = ApiResponse.<Void>error("Bu kurs için ödemeniz işleniyor; lütfen birkaç dakika sonra kontrol edin");
        write(advice, known, 400);
        assertEquals("PAYMENT_PROCESSING", known.getCode());

        var ok = ApiResponse.success("x", "ok");
        write(advice, ok, 200);
        assertNull(ok.getCode());
    }

    private static void write(ApiErrorAdvice advice, Object body, int status) {
        var servlet = new MockHttpServletResponse();
        servlet.setStatus(status);
        advice.beforeBodyWrite(body, null, null, null, null, new ServletServerHttpResponse(servlet));
    }
}
