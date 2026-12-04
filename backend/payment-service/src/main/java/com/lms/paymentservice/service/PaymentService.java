package com.lms.paymentservice.service;

import com.lms.paymentservice.client.CourseClient;
import com.lms.paymentservice.domain.entity.Payment;
import com.lms.paymentservice.domain.enums.PaymentStatus;
import com.lms.paymentservice.dto.request.CreatePaymentIntentRequest;
import com.lms.paymentservice.dto.response.CoursePriceResponse;
import com.lms.paymentservice.dto.response.PaymentIntentResponse;
import com.lms.paymentservice.dto.response.PaymentResponse;
import com.lms.paymentservice.event.PaymentCompletedEvent;
import com.lms.paymentservice.exception.PaymentFailedException;
import com.lms.paymentservice.exception.PaymentNotFoundException;
import com.lms.paymentservice.fraud.FraudDetectionService;
import com.lms.paymentservice.fraud.FraudResult;
import com.lms.paymentservice.mapper.PaymentMapper;
import com.lms.paymentservice.repository.PaymentRepository;
import com.stripe.exception.StripeException;
import com.stripe.model.PaymentIntent;
import com.stripe.net.RequestOptions;
import com.stripe.param.PaymentIntentCreateParams;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.UUID;
import java.util.concurrent.StructuredTaskScope;

@Slf4j
@Service
@RequiredArgsConstructor
public class PaymentService {

    private final PaymentRepository paymentRepository;
    private final CourseClient courseClient;
    private final FraudDetectionService fraudDetectionService;
    private final OutboxService outboxService;
    private final PaymentMapper paymentMapper;

    /** Stripe'ın ödeme durumları: bu durumlardaki bir intent aynı ödeme için tekrar kullanılabilir. */
    private static final java.util.Set<String> REUSABLE_INTENT_STATES =
            java.util.Set.of("requires_payment_method", "requires_confirmation", "requires_action");

    @Transactional
    public PaymentIntentResponse createPaymentIntent(
            CreatePaymentIntentRequest request, UUID studentId) {

        // Çift tıklama veya paralel sekmeler aynı kurs için birden fazla intent oluşturmasın.
        paymentRepository.lockCheckout(studentId + ":" + request.getCourseId());

        if (paymentRepository.existsByStudentIdAndCourseIdAndStatus(
                studentId, request.getCourseId(), PaymentStatus.COMPLETED)) {
            throw new PaymentFailedException("Bu kursa zaten ödeme yapılmış");
        }

        // ── ADIM 1: SIRALI ──
        // Kurs fiyatını mutlaka önce almalıyız çünkü sonraki fraud
        // kontrolü buna bağımlı. Bu adımı paralelleştirmek anlamsız
        // ve yanlıştı (önceki halde placeholder 999 kullanılıyordu).
        com.lms.paymentservice.dto.response.CoursePriceResult result;
        try {
            result = courseClient.getCoursePrice(request.getCourseId());
        } catch (org.springframework.web.reactive.function.client.WebClientResponseException ex) {
            if (ex.getStatusCode().value() == 404) throw new PaymentNotFoundException("Kurs bulunamadı");
            throw new org.springframework.web.server.ResponseStatusException(
                    org.springframework.http.HttpStatus.SERVICE_UNAVAILABLE, "Kurs servisine ulaşılamadı", ex);
        }
        if (result == null || !result.success() || result.data() == null
                || !request.getCourseId().equals(result.data().id())
                || !"PUBLISHED".equals(result.data().status()) || result.data().price() == null) {
            throw new PaymentFailedException("Satın alınabilir kurs bilgisi bulunamadı");
        }
        CoursePriceResponse course = result.data();
        BigDecimal amount = course.effectivePrice();
        if (amount.signum() < 0 || amount.compareTo(course.price()) > 0) {
            throw new PaymentFailedException("Kurs fiyatı geçersiz");
        }
        long amountMinor = toMinorUnits(amount);

        PaymentIntentResponse pending = reusePendingIntent(studentId, request.getCourseId(), amount);
        if (pending != null) return pending;

        // ── ADIM 2: GERÇEK PARALEL İŞ ──
        // Şimdi elimizde gerçek tutar var. Tutar bazlı kural kontrolü
        // ile öğrencinin işlem sıklığı kontrolü birbirinden BAĞIMSIZ,
        // bu yüzden Java 25 Structured Concurrency burada anlamlı.
        FraudResult amountCheck;
        FraudResult velocityCheck;

        try (var scope = StructuredTaskScope.open()) {

            StructuredTaskScope.Subtask<FraudResult> amountTask = scope.fork(() ->
                    fraudDetectionService.checkAmountRisk(studentId, amount, "try"));

            StructuredTaskScope.Subtask<FraudResult> velocityTask = scope.fork(() ->
                    fraudDetectionService.checkVelocity(studentId));

            scope.join();   // JDK 25: tüm subtask'lar başarılı olmalı, yoksa FailedException fırlatır

            amountCheck = amountTask.get();
            velocityCheck = velocityTask.get();

        } catch (StructuredTaskScope.FailedException e) {
            throw new PaymentFailedException("Fraud kontrolü başarısız: " + e.getCause().getMessage());
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new PaymentFailedException("Ödeme işlemi kesintiye uğradı");
        }
        FraudResult fraudResult = FraudResult.combine(amountCheck, velocityCheck);

        if (!fraudResult.passed()) {
            log.warn("Fraud tespiti - StudentId: {}, Risk: {}, Sebep: {}",
                    studentId, fraudResult.riskScore(), fraudResult.reason());
            throw new PaymentFailedException("Ödeme güvenlik kontrolünden geçemedi");
        }

        // ── ADIM 3: Stripe + DB kaydı (öncekiyle aynı) ──
        String idempotencyKey = "lms-checkout-" + studentId + "-" + request.getCourseId() + "-" + amountMinor
                + "-" + paymentRepository.countByStudentIdAndCourseId(studentId, request.getCourseId());
        PaymentIntent intent = createStripeIntent(amountMinor, course.title(), studentId, idempotencyKey);

        Payment payment = Payment.builder()
                .studentId(studentId)
                .courseId(request.getCourseId())
                .courseTitle(course.title())
                .courseThumbnailUrl(course.thumbnailUrl())
                .instructorName(course.instructorName())
                .stripePaymentIntentId(intent.getId())
                .amount(amount)
                .currency("try")
                .status(PaymentStatus.PENDING)
                .fraudCheckPassed(fraudResult.passed())
                .build();

        payment = paymentRepository.save(payment);
        log.info("PaymentIntent oluşturuldu: {}", payment.getId());

        return PaymentIntentResponse.builder()
                .paymentId(payment.getId())
                .clientSecret(intent.getClientSecret())
                .amount(amount)
                .currency("TRY")
                .courseTitle(course.title())
                .build();
    }

    // Stripe Webhook'tan çağrılır
    @Transactional
    public void handlePaymentSucceeded(String stripeIntentId, String chargeId,
                                       String receiptUrl, Long receivedMinor, String currency) {
        Payment payment = paymentRepository
                .findByStripePaymentIntentIdForUpdate(stripeIntentId)
                .orElseThrow(() -> new PaymentNotFoundException(
                        "Ödeme bulunamadı: " + stripeIntentId));

        if (payment.getStatus() != PaymentStatus.PENDING
                && payment.getStatus() != PaymentStatus.PROCESSING
                && payment.getStatus() != PaymentStatus.FAILED) {
            return;
        }
        // Kaydedilen tutar ve para birimi Stripe'ın tahsil ettiğiyle aynı değilse kurs açılmaz.
        long expectedMinor = toMinorUnits(payment.getAmount());
        String expectedCurrency = payment.getCurrency() == null ? "try" : payment.getCurrency();
        if (receivedMinor == null || receivedMinor != expectedMinor
                || currency == null || !expectedCurrency.equalsIgnoreCase(currency)) {
            log.error("Ödeme tutarı uyuşmuyor, manuel inceleme gerekli: payment={} beklenen={} {} gelen={} {}",
                    payment.getId(), expectedMinor, expectedCurrency, receivedMinor, currency);
            payment.setFailureReason("Tahsil edilen tutar kayıtla uyuşmuyor; manuel inceleme gerekli");
            paymentRepository.save(payment);
            return;
        }
        payment.setStatus(PaymentStatus.COMPLETED);
        payment.setStripeChargeId(chargeId);
        payment.setReceiptUrl(receiptUrl);
        payment.setCompletedAt(LocalDateTime.now());
        paymentRepository.save(payment);

        // Enrollment Service e bildir
        outboxService.enqueue("payment-completed",
                payment.getId().toString(),
                new PaymentCompletedEvent(
                        payment.getId(),
                        payment.getStudentId(),
                        payment.getCourseId(),
                        payment.getCourseTitle(),
                        payment.getCourseThumbnailUrl(),
                        payment.getInstructorName(),
                        payment.getAmount()
                ));

        // Notification Service e bildir
        outboxService.enqueue("payment-receipt",
                payment.getId().toString(),
                new PaymentCompletedEvent(
                        payment.getId(),
                        payment.getStudentId(),
                        payment.getCourseId(),
                        payment.getCourseTitle(),
                        payment.getCourseThumbnailUrl(),
                        payment.getInstructorName(),
                        payment.getAmount()
                ));

        log.info("Ödeme tamamlandı: {} - Tutar: {} TRY",
                payment.getId(), payment.getAmount());
    }

    @Transactional
    public void handlePaymentFailed(String stripeIntentId, String failureReason) {
        paymentRepository.findByStripePaymentIntentIdForUpdate(stripeIntentId)
                .ifPresent(payment -> {
                    if (payment.getStatus() != PaymentStatus.PENDING
                            && payment.getStatus() != PaymentStatus.PROCESSING) return;
                    payment.setStatus(PaymentStatus.FAILED);
                    payment.setFailureReason(failureReason);
                    paymentRepository.save(payment);
                    log.warn("Ödeme başarısız: {} - {}", payment.getId(), failureReason);
                });
    }

    @Transactional
    public void handlePaymentCanceled(String stripeIntentId) {
        paymentRepository.findByStripePaymentIntentIdForUpdate(stripeIntentId)
                .ifPresent(payment -> {
                    if (payment.getStatus() != PaymentStatus.PENDING
                            && payment.getStatus() != PaymentStatus.PROCESSING
                            && payment.getStatus() != PaymentStatus.FAILED) return;
                    payment.setStatus(PaymentStatus.CANCELLED);
                    paymentRepository.save(payment);
                    log.info("Ödeme iptal edildi: {}", payment.getId());
                });
    }

    public PaymentResponse getPayment(UUID paymentId, UUID studentId) {
        Payment payment = paymentRepository.findById(paymentId)
                .orElseThrow(() -> new PaymentNotFoundException(
                        "Ödeme bulunamadı: " + paymentId));

        if (!payment.getStudentId().equals(studentId)) {
            throw new PaymentNotFoundException("Bu ödemeye erişim yetkiniz yok");
        }

        return paymentMapper.toResponse(payment);
    }

    public Page<PaymentResponse> getStudentPayments(UUID studentId, Pageable pageable) {
        return paymentRepository.findByStudentId(studentId, pageable)
                .map(paymentMapper::toResponse);
    }

    /** TRY tutarını kuruşa çevirir; kuruştan küçük bir kesir varsa sessizce yuvarlamak yerine reddeder. */
    static long toMinorUnits(BigDecimal amount) {
        try {
            return amount.movePointRight(2).longValueExact();
        } catch (ArithmeticException e) {
            throw new PaymentFailedException("Kurs fiyatı kuruş hassasiyetinde olmalıdır");
        }
    }

    /**
     * Aynı öğrenci ve kurs için henüz ödenmemiş bir intent varsa onu döndürür.
     * Fiyat değiştiyse veya intent artık kullanılamıyorsa eski kaydı iptal eder ve null döner.
     */
    private PaymentIntentResponse reusePendingIntent(UUID studentId, UUID courseId, BigDecimal amount) {
        var existing = paymentRepository.findFirstByStudentIdAndCourseIdAndStatusOrderByCreatedAtDesc(
                studentId, courseId, PaymentStatus.PENDING);
        if (existing.isEmpty()) return null;
        Payment payment = existing.get();
        PaymentIntent intent;
        try {
            intent = PaymentIntent.retrieve(payment.getStripePaymentIntentId());
        } catch (StripeException e) {
            log.error("Stripe hatası: {}", e.getMessage());
            throw new PaymentFailedException("Stripe bağlantı hatası: " + e.getMessage());
        }
        if ("processing".equals(intent.getStatus()) || "succeeded".equals(intent.getStatus())) {
            throw new PaymentFailedException("Bu kurs için ödemeniz işleniyor; lütfen birkaç dakika sonra kontrol edin");
        }
        boolean sameAmount = payment.getAmount() != null && payment.getAmount().compareTo(amount) == 0
                && Long.valueOf(toMinorUnits(amount)).equals(intent.getAmount());
        if (sameAmount && REUSABLE_INTENT_STATES.contains(intent.getStatus())) {
            return PaymentIntentResponse.builder()
                    .paymentId(payment.getId())
                    .clientSecret(intent.getClientSecret())
                    .amount(payment.getAmount())
                    .currency("TRY")
                    .courseTitle(payment.getCourseTitle())
                    .build();
        }
        if (REUSABLE_INTENT_STATES.contains(intent.getStatus())) {
            try {
                intent.cancel();
            } catch (StripeException e) {
                log.warn("Eski PaymentIntent iptal edilemedi: {}", e.getMessage());
            }
        }
        payment.setStatus(PaymentStatus.CANCELLED);
        paymentRepository.save(payment);
        return null;
    }

    private PaymentIntent createStripeIntent(
            long amountMinor, String courseTitle, UUID studentId, String idempotencyKey) {
        try {
            PaymentIntentCreateParams params = PaymentIntentCreateParams.builder()
                    .setAmount(amountMinor)
                    .setCurrency("try")
                    .setDescription("LMS Kurs Satın Alma: " + courseTitle)
                    .putMetadata("studentId", studentId.toString())
                    .setAutomaticPaymentMethods(
                            PaymentIntentCreateParams.AutomaticPaymentMethods.builder()
                                    .setEnabled(true)
                                    .build())
                    .build();

            return PaymentIntent.create(params,
                    RequestOptions.builder().setIdempotencyKey(idempotencyKey).build());

        } catch (StripeException e) {
            log.error("Stripe hatası: {}", e.getMessage());
            throw new PaymentFailedException("Stripe bağlantı hatası: " + e.getMessage());
        }
    }
}
