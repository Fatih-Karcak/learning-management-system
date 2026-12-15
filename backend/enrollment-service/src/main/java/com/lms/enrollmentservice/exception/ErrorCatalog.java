package com.lms.enrollmentservice.exception;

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
        Map.entry("Aktif kayıt bulunamadı", "ENROLLMENT_NOT_ACTIVE"),
        Map.entry("Aynı ödeme için çelişkili iade bilgisi", "-"),
        Map.entry("Boş dosya yüklenemez", "FILE_EMPTY"),
        Map.entry("Boş sertifika üretildi", "-"),
        Map.entry("Bu kurs ücretsiz değil", "COURSE_NOT_FREE"),
        Map.entry("Course Service geçerli kurs bilgisi döndürmedi", "-"),
        Map.entry("Ders belirtilen kursa ve bölüme ait değil", "INVALID_REFERENCE"),
        Map.entry("Ders veya konum geçersiz", "INVALID_POSITION"),
        Map.entry("Dosya boyutu izin verilen sınırı aşıyor", "FILE_TOO_LARGE"),
        Map.entry("Erişim yetkiniz yok", "ACCESS_DENIED"),
        Map.entry("Geçersiz doğrulama kodu", "CERTIFICATE_INVALID"),
        Map.entry("Geçersiz payment-completed olayı", "-"),
        Map.entry("Geçersiz refund olayı", "-"),
        Map.entry("INTERNAL_API_KEY en az 32 karakter olmalı", "-"),
        Map.entry("Kayıt aktif değil", "ENROLLMENT_NOT_ACTIVE"),
        Map.entry("Kayıt bulunamadı", "ENROLLMENT_NOT_FOUND"),
        Map.entry("Kayıt oluşturulamadı", "ENROLLMENT_FAILED"),
        Map.entry("Kendi kursunuza öğrenci olarak kaydolamazsınız", "OWN_COURSE"),
        Map.entry("Kimlik doğrulama gerekli", "AUTHENTICATION_REQUIRED"),
        Map.entry("Kurs duyurusu geçersiz", "INVALID_ANNOUNCEMENT"),
        Map.entry("Kurs öğrencilerine erişim yetkiniz yok", "ACCESS_DENIED"),
        Map.entry("Kursun ders listesi boş", "COURSE_HAS_NO_LESSONS"),
        Map.entry("Kursun ders sayısı hesaplanamadı", "-"),
        Map.entry("Mevcut kayıt aktif değil; yöneticiyle iletişim kurun", "ENROLLMENT_NOT_ACTIVE"),
        Map.entry("MinIO indirme bağlantısı oluşturulamadı", "-"),
        Map.entry("Not bulunamadı", "NOTE_NOT_FOUND"),
        Map.entry("Not konumu ders süresini aşıyor", "INVALID_POSITION"),
        Map.entry("Notun dersi kursa ait değil", "INVALID_REFERENCE"),
        Map.entry("Password authentication disabled", "-"),
        Map.entry("Plan tarihi geçersiz", "INVALID_DATE"),
        Map.entry("Sertifika PDF oluşturulamadı", "-"),
        Map.entry("Sertifika bulunamadı", "CERTIFICATE_NOT_FOUND"),
        Map.entry("Sertifika geçerli değil", "CERTIFICATE_INVALID"),
        Map.entry("Sunucu hatası", "SERVER_ERROR"),
        Map.entry("Sunucu hatası oluştu", "SERVER_ERROR"),
        Map.entry("Video konumu ders süresinin dışında", "INVALID_POSITION"),
        Map.entry("Video ve geçerli ders süresi gerekli", "VIDEO_REQUIRED"),
        Map.entry("Yalnızca yayındaki ve ders içeren kursa kayıt yapılabilir", "COURSE_NOT_ENROLLABLE"),
        Map.entry("Ödemeli kaydın erişimi ödeme/iade akışından yönetilir", "ACCESS_DENIED"),
        Map.entry("Öğrenci adı alınamadı", "-"),
        Map.entry("Öğrenci bulunamadı", "STUDENT_NOT_FOUND"),
        Map.entry("İade ile kayıt bilgileri uyuşmuyor", "-"),
        Map.entry("İade kaydı tutarsız", "-"),
        Map.entry("İptal gerekçesi gerekli", "REASON_REQUIRED"),
        Map.entry("İstek alanları geçersiz veya eksik", "BAD_REQUEST"),
        Map.entry("İzleme süresi ders süresini aşamaz", "INVALID_POSITION"),
        Map.entry("İzleme süresi geriye alınamaz", "INVALID_POSITION")
    );

    /** Messages built by concatenation, matched on their fixed beginning. */
    static final Map<String, String> PREFIX = Map.ofEntries(
        Map.entry("Bu ders türünün tamamlanması", "LESSON_COMPLETION_NOT_MANUAL"),
        Map.entry("Kurs için farklı ödeme kaydı mevcut.", "PAYMENT_CONFLICT"),
        Map.entry("MinIO dosya yükleme başarısız:", "-"),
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
