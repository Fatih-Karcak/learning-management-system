package com.lms.courseservice.exception;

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
        Map.entry("Alt kategorileri olan kategori silinemez", "CATEGORY_HAS_CHILDREN"),
        Map.entry("Altyazı WebVTT olmalı", "CAPTION_NOT_WEBVTT"),
        Map.entry("Altyazı dili gerekli", "CAPTION_LANGUAGE_REQUIRED"),
        Map.entry("Açılış tarihi son tarihten önce olmalı", "DEADLINE_ORDER_INVALID"),
        Map.entry("Bekleyen davet bulunamadı", "INVITATION_NOT_FOUND"),
        Map.entry("Bir kursta en fazla 20 ortak eğitmen olabilir", "TEAM_LIMIT_REACHED"),
        Map.entry("Bu bölüme ders ekleme yetkiniz yok", "ACCESS_DENIED"),
        Map.entry("Bu bölümü silme yetkiniz yok", "ACCESS_DENIED"),
        Map.entry("Bu dersi silme yetkiniz yok", "ACCESS_DENIED"),
        Map.entry("Bu dersin eğitmeni değilsiniz", "NOT_LESSON_INSTRUCTOR"),
        Map.entry("Bu dersin videosunu değiştirme yetkiniz yok", "ACCESS_DENIED"),
        Map.entry("Bu e-posta adresiyle kayıtlı aktif eğitmen bulunamadı", "INSTRUCTOR_NOT_FOUND"),
        Map.entry("Bu işlem için kursa kayıtlı olmalısınız", "ENROLLMENT_REQUIRED"),
        Map.entry("Bu kategori adı zaten var", "CATEGORY_NAME_TAKEN"),
        Map.entry("Bu kursa bölüm ekleme yetkiniz yok", "ACCESS_DENIED"),
        Map.entry("Bu kursa zaten yorum yaptınız", "REVIEW_ALREADY_EXISTS"),
        Map.entry("Bu kursu düzenleme yetkiniz yok", "ACCESS_DENIED"),
        Map.entry("Bu kursun tarihlerini düzenleme yetkiniz yok", "ACCESS_DENIED"),
        Map.entry("Bu soruyu silme yetkiniz yok", "ACCESS_DENIED"),
        Map.entry("Bu teslim siz açtıktan sonra değişti. Güncel hâlini görüp yeniden değerlendirin.", "SUBMISSION_CHANGED"),
        Map.entry("Bu test henüz açılmadı", "QUIZ_NOT_OPEN"),
        Map.entry("Bu testin son tarihi geçti", "DEADLINE_PASSED"),
        Map.entry("Bu yorumu silme yetkiniz yok", "ACCESS_DENIED"),
        Map.entry("Bu ödev henüz teslime açılmadı", "SUBMISSION_NOT_OPEN"),
        Map.entry("Bölüm başka bir kursa ait", "INVALID_REFERENCE"),
        Map.entry("Bölüm bulunamadı", "SECTION_NOT_FOUND"),
        Map.entry("Bölümde en fazla 200 ders olabilir", "SECTION_LESSON_LIMIT"),
        Map.entry("Deneme hakkınız doldu", "ATTEMPT_LIMIT_REACHED"),
        Map.entry("Ders başka bir kursa ait", "INVALID_REFERENCE"),
        Map.entry("Ders bu kursa ait değil", "INVALID_REFERENCE"),
        Map.entry("Ders bu kursta yayımlanmış değil. Tarih, ders yayımlandıktan sonra ayarlanabilir.", "LESSON_NOT_PUBLISHED"),
        Map.entry("Ders bulunamadı", "LESSON_NOT_FOUND"),
        Map.entry("Ders kimliği veya türü geçersiz", "INVALID_REFERENCE"),
        Map.entry("Ders kursa ait değil", "INVALID_REFERENCE"),
        Map.entry("Ders kursa veya istenen türe ait değil", "INVALID_REFERENCE"),
        Map.entry("Ders metni çok uzun", "LESSON_TEXT_TOO_LONG"),
        Map.entry("Ders tamamlanması kaydedilemedi", "COMPLETION_NOT_SAVED"),
        Map.entry("Değerlendirme bulunamadı", "ASSESSMENT_NOT_FOUND"),
        Map.entry("Dosya boyutu izin verilen sınırı aşıyor", "FILE_TOO_LARGE"),
        Map.entry("Doğru yanıt seçenekler arasında değil", "QUIZ_INVALID"),
        Map.entry("Düzeltme gerekçesi gerekli", "REASON_REQUIRED"),
        Map.entry("Düzeltme için geri bildirim gerekli", "FEEDBACK_REQUIRED"),
        Map.entry("Dışa aktarma çok büyük; lütfen kurs veya değerlendirme seçin", "EXPORT_TOO_LARGE"),
        Map.entry("Ek bağlantısı http veya https olmalı", "INVALID_URL"),
        Map.entry("Ekibi yalnızca kurs sahibi yönetebilir", "OWNER_ONLY"),
        Map.entry("En az bir ders gerekli", "COURSE_HAS_NO_LESSONS"),
        Map.entry("En fazla 100 bölüm olabilir", "SECTION_LIMIT"),
        Map.entry("En fazla 25 kişisel şablon saklayabilirsiniz", "TEMPLATE_LIMIT"),
        Map.entry("Erişim yetkiniz yok", "ACCESS_DENIED"),
        Map.entry("Eğitmen doğrulanamadı", "-"),
        Map.entry("Filtre geçersiz", "INVALID_FILTER"),
        Map.entry("Gerekçe gerekli", "REASON_REQUIRED"),
        Map.entry("Geçersiz durum filtresi", "INVALID_FILTER"),
        Map.entry("Geçersiz kayıt olayı", "-"),
        Map.entry("Hedef kitle açıklaması çok uzun", "TEXT_TOO_LONG"),
        Map.entry("Karar gerekçesi gerekli", "REASON_REQUIRED"),
        Map.entry("Kategori bulunamadı", "CATEGORY_NOT_FOUND"),
        Map.entry("Kaynak adresi HTTPS olmalı", "INVALID_URL"),
        Map.entry("Kaynak adresi geçersiz", "INVALID_URL"),
        Map.entry("Kaynak bilgileri geçersiz", "INVALID_RESOURCE"),
        Map.entry("Kaynak bu kursa ve eğitmene ait değil", "INVALID_REFERENCE"),
        Map.entry("Kaynak listesi geçersiz", "INVALID_RESOURCE"),
        Map.entry("Kayıt bilgilerine şu anda ulaşılamıyor", "SERVICE_UNAVAILABLE"),
        Map.entry("Kayıt bilgisi doğrulanamadı", "ENROLLMENT_UNVERIFIED"),
        Map.entry("Kayıt bu öğrenciye ve kursa ait değil", "ACCESS_DENIED"),
        Map.entry("Kayıt doğrulanamadı", "ENROLLMENT_UNVERIFIED"),
        Map.entry("Kayıt servisine ulaşılamadı", "SERVICE_UNAVAILABLE"),
        Map.entry("Kimlik doğrulama gerekli", "AUTHENTICATION_REQUIRED"),
        Map.entry("Kurs bulunamadı", "COURSE_NOT_FOUND"),
        Map.entry("Kurs fiyatı veya indirimli fiyat geçersiz", "INVALID_PRICE"),
        Map.entry("Kurs inceleme sırasında değil", "COURSE_NOT_IN_REVIEW"),
        Map.entry("Kurs içeren kategori silinemez", "CATEGORY_HAS_COURSES"),
        Map.entry("Kurs kimliği uyuşmuyor", "INVALID_REFERENCE"),
        Map.entry("Kurs sahibi zaten ekipte", "OWNER_ALREADY_MEMBER"),
        Map.entry("Kurs size ait değil", "ACCESS_DENIED"),
        Map.entry("Kurs yayınlanabilmesi için en az bir ders gerekli", "COURSE_HAS_NO_LESSONS"),
        Map.entry("Kursa kayıt olun", "ENROLLMENT_REQUIRED"),
        Map.entry("Medya kitaplığından bir video veya geçerli bir video adresi seçin", "VIDEO_REQUIRED"),
        Map.entry("Onaylanmış ödev tekrar gönderilemez", "ASSIGNMENT_ACCEPTED"),
        Map.entry("Password authentication disabled", "-"),
        Map.entry("Servis kimliği doğrulanamadı", "-"),
        Map.entry("Seviye veya fiyat geçersiz", "INVALID_PRICE"),
        Map.entry("Seçilen soru sayısı bankayı aşıyor", "QUIZ_INVALID"),
        Map.entry("Soru bulunamadı", "QUESTION_NOT_FOUND"),
        Map.entry("Soru-cevap için kursa kayıtlı olmalısınız", "ENROLLMENT_REQUIRED"),
        Map.entry("Sunucu hatası", "SERVER_ERROR"),
        Map.entry("Sunucu hatası oluştu", "SERVER_ERROR"),
        Map.entry("Tamamlanmış ödevin kabulü geri alınamaz", "ASSIGNMENT_ACCEPTED"),
        Map.entry("Tarih geçerli bir aralıkta değil", "INVALID_DATE"),
        Map.entry("Tarih yalnızca test ve ödev derslerine eklenebilir", "DEADLINE_TYPE_INVALID"),
        Map.entry("Taslak 10 MB sınırını aşıyor", "DRAFT_TOO_LARGE"),
        Map.entry("Taslak başka bir pencerede değişti. Yenileyip değişikliklerinizi yeniden uygulayın", "DRAFT_CHANGED"),
        Map.entry("Taslak değişti; güncel halini kaydedip tekrar deneyin", "DRAFT_CHANGED"),
        Map.entry("Taslak eksik", "INVALID_DRAFT"),
        Map.entry("Teslim bulunamadı", "SUBMISSION_NOT_FOUND"),
        Map.entry("Test henüz hazırlanmadı", "QUIZ_NOT_READY"),
        Map.entry("Test oturumu size ait değil", "ACCESS_DENIED"),
        Map.entry("Test oturumu zaten gönderildi", "ALREADY_SUBMITTED"),
        Map.entry("Test soruları geçersiz", "QUIZ_INVALID"),
        Map.entry("Test süresi doldu", "QUIZ_TIME_UP"),
        Map.entry("Test tanımı geçersiz", "QUIZ_INVALID"),
        Map.entry("Tüm soruları yanıtlayın", "ANSWER_ALL"),
        Map.entry("Uzatma bulunamadı", "EXTENSION_NOT_FOUND"),
        Map.entry("Uzatma gerekçesi gerekli (en fazla 500 karakter)", "EXTENSION_REASON_REQUIRED"),
        Map.entry("Uzatma için önce bu değerlendirmeye bir son tarih ekleyin", "EXTENSION_NEEDS_DEADLINE"),
        Map.entry("Uzatılmış tarih, kursun son tarihinden sonra olmalı", "EXTENSION_NOT_LATER"),
        Map.entry("Video adresi geçersiz", "INVALID_URL"),
        Map.entry("Video adresi http veya https olmalı", "INVALID_URL"),
        Map.entry("Video bağlantısı doğrulanamadı", "VIDEO_LINK_UNVERIFIED"),
        Map.entry("Video bulunamadı", "VIDEO_NOT_FOUND"),
        Map.entry("Video derse bağlanamadı; içerik servisini kontrol edin", "VIDEO_ATTACH_FAILED"),
        Map.entry("Video doğrulanamadı", "VIDEO_LINK_UNVERIFIED"),
        Map.entry("Video işlenemedi veya başka bir kursa bağlı", "VIDEO_OTHER_COURSE"),
        Map.entry("Video yalnızca video veya okuma türündeki bir derse eklenebilir", "VIDEO_LESSON_TYPE"),
        Map.entry("Videoyu medya kitaplığından seçin", "VIDEO_REQUIRED"),
        Map.entry("Yalnızca kendi videonuzu kullanabilirsiniz", "ACCESS_DENIED"),
        Map.entry("Yanıt bulunamadı", "ANSWER_NOT_FOUND"),
        Map.entry("Yanıtlar test sorularıyla uyuşmuyor", "QUIZ_INVALID"),
        Map.entry("Yanıtı yalnızca soru sahibi veya eğitmen kabul edebilir", "ACCESS_DENIED"),
        Map.entry("Yayımlanmış ders silinemez veya türü değiştirilemez. İçeriği güncelleyebilir ya da kursu arşivleyebilirsiniz", "PUBLISHED_LESSON_LOCKED"),
        Map.entry("Yayımlanmış kursun son dersi silinemez", "PUBLISHED_LESSON_LOCKED"),
        Map.entry("Yayımlanmış kursun tüm dersleri silinemez", "PUBLISHED_LESSON_LOCKED"),
        Map.entry("Yayın başvurusunu yalnızca kurs sahibi yönetebilir", "OWNER_ONLY"),
        Map.entry("Yayın kontrol listesini tamamlayın", "CHECKLIST_INCOMPLETE"),
        Map.entry("Yayındaki veya incelemedeki kursu çalışma taslağından düzenleyin", "USE_WORKSPACE"),
        Map.entry("Yeni son tarih gerekli", "EXTENSION_DATE_REQUIRED"),
        Map.entry("Yinelenen bölüm", "DUPLICATE_ITEM"),
        Map.entry("Yinelenen soru kimliği", "DUPLICATE_ITEM"),
        Map.entry("Yinelenen yanıt", "DUPLICATE_ITEM"),
        Map.entry("Yorum bulunamadı", "REVIEW_NOT_FOUND"),
        Map.entry("Ödev bulunamadı", "ASSIGNMENT_NOT_FOUND"),
        Map.entry("Ödev dosyası size ve kursa ait değil", "ACCESS_DENIED"),
        Map.entry("Önce güncel taslağı kaydedin", "DRAFT_CHANGED"),
        Map.entry("Önce testi başlatın", "QUIZ_NOT_STARTED"),
        Map.entry("Öğrenci bu kursa kayıtlı değil", "STUDENT_NOT_ENROLLED"),
        Map.entry("İlerleme servisine ulaşılamadı; tekrar deneyin", "SERVICE_UNAVAILABLE"),
        Map.entry("İnceleme sürüyor; önce başvuruyu geri çekin", "REVIEW_PENDING"),
        Map.entry("İncelenen taslak değişti", "DRAFT_CHANGED"),
        Map.entry("İndirimli fiyat geçersiz", "INVALID_PRICE"),
        Map.entry("İstek alanları geçersiz veya eksik", "BAD_REQUEST"),
        Map.entry("İçerik servisine ulaşılamadı", "SERVICE_UNAVAILABLE"),
        Map.entry("Şablon bulunamadı", "TEMPLATE_NOT_FOUND")
    );

    /** Messages built by concatenation, matched on their fixed beginning. */
    static final Map<String, String> PREFIX = Map.ofEntries(
        Map.entry("Ders içeriği gerekli:", "LESSON_CONTENT_REQUIRED"),
        Map.entry("Kurs bulunamadı:", "COURSE_NOT_FOUND"),
        Map.entry("Test soruları hazırlanmalı:", "QUIZ_QUESTIONS_REQUIRED"),
        Map.entry("Unexpected value:", "-"),
        Map.entry("Video adresi ve süresi gerekli:", "VIDEO_REQUIRED"),
        Map.entry("Video işleme tamamlanmalı:", "VIDEO_PROCESSING_REQUIRED")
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
