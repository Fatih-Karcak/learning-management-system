package com.lms.notificationservice.exception;

import java.util.Map;

/**
 * Stable error codes for the messages this service sends. Clients translate the code; the Turkish
 * text stays as a readable fallback. A code of "-" marks an internal message (configuration,
 * storage or provider details) that is replaced by a generic server error before it leaves the
 * service. Messages with no entry fall back to a code derived from the HTTP status.
 *
 * <p>Generated from the shared error catalog; {@code ErrorCatalogTest} fails when a thrown message
 * has no entry, so new messages get a code.
 */
public final class ErrorCatalog {

    public static final String INTERNAL = "-";

    static final Map<String, String> EXACT = Map.ofEntries(
        Map.entry("Alıcı e-posta adresi boş", "-"),
        Map.entry("Bildirim alıcısı eksik", "-"),
        Map.entry("Bildirim tercihlerine ulaşılamadı", "PREFERENCES_UNAVAILABLE"),
        Map.entry("Dosya boyutu izin verilen sınırı aşıyor", "FILE_TOO_LARGE"),
        Map.entry("Erişim yetkiniz yok", "ACCESS_DENIED"),
        Map.entry("Geçersiz bildirim kategorisi", "INVALID_FILTER"),
        Map.entry("Kimlik doğrulama gerekli", "AUTHENTICATION_REQUIRED"),
        Map.entry("Kullanıcıya ulaşılamadı", "SERVICE_UNAVAILABLE"),
        Map.entry("Password authentication disabled", "-"),
        Map.entry("Sunucu hatası", "SERVER_ERROR"),
        Map.entry("Sunucu hatası oluştu", "SERVER_ERROR"),
        Map.entry("İstek alanları geçersiz veya eksik", "BAD_REQUEST")
    );

    /** Messages built by concatenation, matched on their fixed beginning. */
    static final Map<String, String> PREFIX = Map.ofEntries(
        Map.entry("Unexpected value:", "-"),
        Map.entry("e-posta gönderilemedi", "-")
    );

    private ErrorCatalog() {
    }

    /** The code for a message, or null when the message is not in the catalog. */
    public static String codeFor(String message) {
        if (message == null) return null;
        String code = EXACT.get(message);
        if (code == null) code = EXACT.get(message.strip());
        if (code != null) return code;
        for (var entry : PREFIX.entrySet())
            if (message.startsWith(entry.getKey())) return entry.getValue();
        return null;
    }

    /** Code for a response that carries no catalogued message. */
    public static String forStatus(int status) {
        return switch (status) {
            case 400 -> "BAD_REQUEST";
            case 401 -> "AUTHENTICATION_REQUIRED";
            case 403 -> "ACCESS_DENIED";
            case 404 -> "NOT_FOUND";
            case 409 -> "CONFLICT";
            case 413 -> "PAYLOAD_TOO_LARGE";
            case 429 -> "RATE_LIMITED";
            case 502, 503, 504 -> "SERVICE_UNAVAILABLE";
            default -> status >= 500 ? "SERVER_ERROR" : "REQUEST_FAILED";
        };
    }
}
