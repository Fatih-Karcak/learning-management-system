package com.lms.userservice.exception;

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
        Map.entry("APP_MFA_ENCRYPTION_KEY en az 32 karakter olmalıdır", "-"),
        Map.entry("APP_MFA_ENCRYPTION_KEY, JWT_SECRET ile aynı olamaz", "-"),
        Map.entry("Bağlantı geçersiz veya kullanılmış", "LINK_INVALID"),
        Map.entry("Bağlantının süresi doldu veya kullanılmış", "LINK_EXPIRED"),
        Map.entry("Bu rol herkese açık kayıtta kullanılamaz", "ROLE_NOT_ALLOWED"),
        Map.entry("Dosya boyutu izin verilen sınırı aşıyor", "FILE_TOO_LARGE"),
        Map.entry("Doğrulama bağlantısının süresi doldu", "LINK_EXPIRED"),
        Map.entry("Doğrulama kodu gerekli, geçersiz veya kullanılmış", "MFA_CODE_INVALID"),
        Map.entry("En fazla 500 kullanıcı istenebilir", "BATCH_TOO_LARGE"),
        Map.entry("Erişim yetkiniz yok", "ACCESS_DENIED"),
        Map.entry("Gerekçe gerekli", "REASON_REQUIRED"),
        Map.entry("Geçersiz doğrulama token'ı", "LINK_INVALID"),
        Map.entry("Geçersiz e-posta veya şifre", "INVALID_CREDENTIALS"),
        Map.entry("Geçersiz saat dilimi", "INVALID_TIME_ZONE"),
        Map.entry("Hedef kullanıcı yönetici olmalı", "TARGET_NOT_ADMIN"),
        Map.entry("Hesabınız aktif değil", "ACCOUNT_INACTIVE"),
        Map.entry("Hesap aktif değil", "ACCOUNT_INACTIVE"),
        Map.entry("Hesap bulunamadı", "INVALID_CREDENTIALS"),
        Map.entry("Kendi yetkinizi değiştiremezsiniz veya kapsam geçersiz", "SELF_CHANGE_FORBIDDEN"),
        Map.entry("Kendi yönetici yetkinizi veya durumunuzu değiştiremezsiniz", "SELF_CHANGE_FORBIDDEN"),
        Map.entry("Kimlik doğrulama gerekli", "AUTHENTICATION_REQUIRED"),
        Map.entry("Kullanıcı bulunamadı", "USER_NOT_FOUND"),
        Map.entry("Mevcut şifre yanlış", "WRONG_PASSWORD"),
        Map.entry("Oturum geçersiz", "SESSION_INVALID"),
        Map.entry("Oturum geçersiz veya daha önce yenilendi", "SESSION_INVALID"),
        Map.entry("Oturum iptal edildi", "SESSION_INVALID"),
        Map.entry("Oturum sona erdi", "SESSION_INVALID"),
        Map.entry("Parola yanlış", "WRONG_PASSWORD"),
        Map.entry("Son tam yetkili yönetici kaldırılamaz", "LAST_ADMIN"),
        Map.entry("Sunucu hatası", "SERVER_ERROR"),
        Map.entry("Sunucu hatası oluştu", "SERVER_ERROR"),
        Map.entry("Talep zaten işlendi", "ALREADY_PROCESSED"),
        Map.entry("Tam yönetici yetkisi gerekli", "FULL_ADMIN_REQUIRED"),
        Map.entry("Yönetici bulunamadı", "USER_NOT_FOUND"),
        Map.entry("Yönetici hesabı aktif değil", "ACCOUNT_INACTIVE"),
        Map.entry("Yönetici hesabını başka bir yönetici devre dışı bırakmalıdır", "SELF_CHANGE_FORBIDDEN"),
        Map.entry("Çok fazla doğrulama denemesi; daha sonra deneyin", "TOO_MANY_ATTEMPTS"),
        Map.entry("Çok fazla giriş denemesi. 10 dakika sonra tekrar deneyin", "TOO_MANY_ATTEMPTS"),
        Map.entry("Önce doğrulama kurulumu yapın", "MFA_SETUP_REQUIRED"),
        Map.entry("Önce yönetici rolünüzü başka bir yönetici değiştirmeli", "SELF_CHANGE_FORBIDDEN"),
        Map.entry("İki aşamalı doğrulama zaten açık", "MFA_ALREADY_ENABLED"),
        Map.entry("İlk yönetici e-postası başka bir hesap tarafından kullanılıyor", "-"),
        Map.entry("İlk yönetici için geçerli e-posta ve en az 12 karakter parola gerekli", "-"),
        Map.entry("İstek alanları geçersiz veya eksik", "BAD_REQUEST")
    );

    /** Messages built by concatenation, matched on their fixed beginning. */
    static final Map<String, String> PREFIX = Map.ofEntries(
        Map.entry("Bu e-posta adresi zaten kayıtlı:", "EMAIL_TAKEN"),
        Map.entry("Kullanıcı bulunamadı:", "USER_NOT_FOUND"),
        Map.entry("Unexpected value:", "-")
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
