package com.lms.contentservice.exception;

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
        Map.entry("Altyazı en fazla 1 MB olabilir", "CAPTION_TOO_LARGE"),
        Map.entry("Bu içeriğe erişim yetkiniz yok", "ACCESS_DENIED"),
        Map.entry("Bu içeriği görüntülemek için kursa kayıtlı olmalısınız", "ENROLLMENT_REQUIRED"),
        Map.entry("Bu kursa içerik ekleme yetkiniz yok", "ACCESS_DENIED"),
        Map.entry("Bu medyayı silme yetkiniz yok", "ACCESS_DENIED"),
        Map.entry("Bu videoyu izlemek için kursa kayıt olun", "ENROLLMENT_REQUIRED"),
        Map.entry("Derse bağlı medya silinemez; mevcut öğrencilerin erişimi korunur", "MEDIA_IN_USE"),
        Map.entry("Dosya 25 MB sınırını aşıyor veya boş", "FILE_TOO_LARGE"),
        Map.entry("Dosya amacı geçersiz", "INVALID_FILE_PURPOSE"),
        Map.entry("Dosya boyutu izin verilen sınırı aşıyor", "FILE_TOO_LARGE"),
        Map.entry("Dosya boş olamaz", "FILE_EMPTY"),
        Map.entry("Dosya en fazla 25 MB olabilir", "FILE_TOO_LARGE"),
        Map.entry("Dosya güvenlik taramasından geçemedi", "FILE_REJECTED"),
        Map.entry("Dosya tarama servisi kullanılamıyor", "SCANNER_UNAVAILABLE"),
        Map.entry("Dosyaya erişim yetkiniz yok", "ACCESS_DENIED"),
        Map.entry("Erişim yetkiniz yok", "ACCESS_DENIED"),
        Map.entry("FFmpeg başlatılamadı. FFmpeg kurulumunu ve VIDEO_FFMPEG yolunu kontrol edin", "-"),
        Map.entry("Geçerli WebVTT altyazısı gerekli", "CAPTION_NOT_WEBVTT"),
        Map.entry("Görsel okunamadı", "IMAGE_UNREADABLE"),
        Map.entry("Kaynak yüklemek için eğitmen yetkisi gerekli", "INSTRUCTOR_REQUIRED"),
        Map.entry("Kimlik doğrulama gerekli", "AUTHENTICATION_REQUIRED"),
        Map.entry("Metin UTF-8 olmalı", "TEXT_NOT_UTF8"),
        Map.entry("Metin dosyası geçersiz", "INVALID_FILE"),
        Map.entry("Password authentication disabled", "-"),
        Map.entry("Resim boyutu 10MB sınırını aşıyor", "FILE_TOO_LARGE"),
        Map.entry("Servis kimliği doğrulanamadı", "-"),
        Map.entry("Sunucu hatası", "SERVER_ERROR"),
        Map.entry("Sunucu hatası oluştu", "SERVER_ERROR"),
        Map.entry("Video başka bir kursa bağlı; bu kurs için yeniden yükleyin", "VIDEO_OTHER_COURSE"),
        Map.entry("Video bilgileri okunamadı; dosyayı kontrol edin", "-"),
        Map.entry("Video boyutu 2GB sınırını aşıyor", "FILE_TOO_LARGE"),
        Map.entry("Video henüz hazır değil", "VIDEO_NOT_READY"),
        Map.entry("Video henüz hazır değil veya bulunamadı", "VIDEO_NOT_READY"),
        Map.entry("Video işleme 30 dakika sınırını aştı", "-"),
        Map.entry("Video parçası bulunamadı", "VIDEO_NOT_FOUND"),
        Map.entry("Video süresi okunamadı; dosyayı kontrol edin", "-"),
        Map.entry("Yalnızca PDF, UTF-8 TXT ve WebVTT kabul edilir", "UNSUPPORTED_FILE"),
        Map.entry("Yalnızca geçerli JPEG, PNG ve WebP görselleri kabul edilir", "UNSUPPORTED_FILE"),
        Map.entry("Yalnızca kendi videonuzu derse ekleyebilirsiniz", "ACCESS_DENIED"),
        Map.entry("Yalnızca kurs eğitmeni kaynak ekleyebilir", "ACCESS_DENIED"),
        Map.entry("Yalnızca size ait başarısız video yeniden işlenebilir", "ACCESS_DENIED"),
        Map.entry("Ödev dosyası için öğrenci kaydı gerekli", "ENROLLMENT_REQUIRED"),
        Map.entry("İstek alanları geçersiz veya eksik", "BAD_REQUEST"),
        Map.entry("İşlenemeyen dosya derse eklenemez; videoyu yeniden yükleyin", "VIDEO_NOT_READY")
    );

    /** Messages built by concatenation, matched on their fixed beginning. */
    static final Map<String, String> PREFIX = Map.ofEntries(
        Map.entry("Bucket kontrol/oluşturma hatası:", "-"),
        Map.entry("Dosya indirilemedi:", "-"),
        Map.entry("Dosya silinemedi:", "-"),
        Map.entry("Dosya yüklenemedi:", "-"),
        Map.entry("HLS dosyaları silinemedi:", "-"),
        Map.entry("HLS dosyası silinemedi:", "-"),
        Map.entry("Manifest okunamadı:", "-"),
        Map.entry("Medya bulunamadı:", "MEDIA_NOT_FOUND"),
        Map.entry("Resim yüklenemedi:", "-"),
        Map.entry("Sadece resim dosyaları kabul edilir:", "UNSUPPORTED_FILE"),
        Map.entry("Sadece video dosyaları kabul edilir:", "UNSUPPORTED_FILE"),
        Map.entry("URL üretilemedi:", "-"),
        Map.entry("Unexpected value:", "-"),
        Map.entry("Video dönüştürülemedi (exit=", "-"),
        Map.entry("Video yüklenemedi:", "-")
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
