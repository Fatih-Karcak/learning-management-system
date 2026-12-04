package com.lms.paymentservice.service;

import com.lms.paymentservice.client.CourseClient;
import com.lms.paymentservice.domain.entity.Payment;
import com.lms.paymentservice.domain.enums.PaymentStatus;
import com.lms.paymentservice.dto.request.CreatePaymentIntentRequest;
import com.lms.paymentservice.dto.response.*;
import com.lms.paymentservice.fraud.*;
import com.lms.paymentservice.mapper.PaymentMapper;
import com.lms.paymentservice.repository.PaymentRepository;
import com.stripe.model.PaymentIntent;
import com.stripe.net.RequestOptions;
import com.stripe.param.PaymentIntentCreateParams;
import org.junit.jupiter.api.Test;
import java.math.BigDecimal;
import java.util.Optional;
import java.util.UUID;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class PaymentRegressionTest {
    private final PaymentRepository payments = mock(PaymentRepository.class);
    private final CourseClient courses = mock(CourseClient.class);
    private final FraudDetectionService fraud = mock(FraudDetectionService.class);
    private final OutboxService outbox = mock(OutboxService.class);
    private final PaymentService service = new PaymentService(payments, courses, fraud, outbox, mock(PaymentMapper.class));

    private Payment payment(PaymentStatus status) {
        var payment = Payment.builder().id(UUID.randomUUID()).studentId(UUID.randomUUID())
                .courseId(UUID.randomUUID()).amount(new BigDecimal("100"))
                .stripePaymentIntentId("pi_local_test").status(status).build();
        when(payments.findByStripePaymentIntentIdForUpdate("pi_local_test")).thenReturn(Optional.of(payment));
        return payment;
    }

    @Test void duplicateSuccessEnqueuesEachEventOnce() {
        var payment = payment(PaymentStatus.PENDING);
        service.handlePaymentSucceeded("pi_local_test", "ch_local_test", null, 10000L, "try");
        service.handlePaymentSucceeded("pi_local_test", "ch_local_test", null, 10000L, "try");
        assertEquals(PaymentStatus.COMPLETED, payment.getStatus());
        verify(payments, times(1)).save(payment);
        verify(outbox, times(1)).enqueue(eq("payment-completed"), eq(payment.getId().toString()), any());
        verify(outbox, times(1)).enqueue(eq("payment-receipt"), eq(payment.getId().toString()), any());
    }

    @Test void lateSuccessCannotOverwriteTerminalState() {
        for (PaymentStatus state : new PaymentStatus[]{PaymentStatus.REFUNDED,
                PaymentStatus.PARTIALLY_REFUNDED, PaymentStatus.CANCELLED, PaymentStatus.COMPLETED}) {
            var payment = payment(state);
            service.handlePaymentSucceeded("pi_local_test", "ch_local_test", null, 10000L, "try");
            assertEquals(state, payment.getStatus());
        }
        verifyNoInteractions(outbox);
        verify(payments, never()).save(any());
    }

    @Test void lateFailureCannotOverwriteCompletedOrRefundedState() {
        for (PaymentStatus state : new PaymentStatus[]{PaymentStatus.COMPLETED, PaymentStatus.REFUNDED}) {
            var payment = payment(state);
            service.handlePaymentFailed("pi_local_test", "old failure");
            assertEquals(state, payment.getStatus());
        }
        verify(payments, never()).save(any());
    }

    @Test void resolvedCoursePriceReachesStripeSdkAndCreatesPendingPayment() throws Exception {
        UUID courseId = UUID.randomUUID(); UUID studentId = UUID.randomUUID();
        when(courses.getCoursePrice(courseId)).thenReturn(new CoursePriceResult(true,
                new CoursePriceResponse(courseId, "Test Course", null, "Instructor",
                        new BigDecimal("100.00"), new BigDecimal("80.00"), "PUBLISHED")));
        when(fraud.checkAmountRisk(eq(studentId), any(), eq("try"))).thenReturn(FraudResult.safe());
        when(fraud.checkVelocity(studentId)).thenReturn(FraudResult.safe());
        when(payments.save(any())).thenAnswer(call -> {
            Payment payment = call.getArgument(0); payment.setId(UUID.randomUUID()); return payment;
        });
        var intent = new PaymentIntent(); intent.setId("pi_local_test"); intent.setClientSecret("local-test-only");
        try (var stripe = mockStatic(PaymentIntent.class)) {
            stripe.when(() -> PaymentIntent.create(any(PaymentIntentCreateParams.class), any(RequestOptions.class)))
                    .thenReturn(intent);
            var request = new CreatePaymentIntentRequest(); request.setCourseId(courseId);
            var response = service.createPaymentIntent(request, studentId);
            assertEquals(new BigDecimal("80.00"), response.getAmount());
            assertNotNull(response.getPaymentId());
            stripe.verify(() -> PaymentIntent.create(
                    argThat((PaymentIntentCreateParams params) ->
                            params.getAmount() == 8000L && "try".equals(params.getCurrency())),
                    argThat((RequestOptions options) -> options.getIdempotencyKey()
                            .equals("lms-checkout-" + studentId + "-" + courseId + "-8000-0"))));
        }
        verify(payments).lockCheckout(studentId + ":" + courseId);
    }

    @Test void successWithDifferentAmountOrCurrencyDoesNotUnlockTheCourse() {
        for (Object[] received : new Object[][]{{1L, "try"}, {10000L, "usd"}, {null, "try"}}) {
            var payment = payment(PaymentStatus.PENDING);
            service.handlePaymentSucceeded("pi_local_test", "ch_local_test", null,
                    (Long) received[0], (String) received[1]);
            assertEquals(PaymentStatus.PENDING, payment.getStatus());
            assertNotNull(payment.getFailureReason());
        }
        verifyNoInteractions(outbox);
    }

    @Test void canceledIntentClosesOnlyUnfinishedPayments() {
        var pending = payment(PaymentStatus.PENDING);
        service.handlePaymentCanceled("pi_local_test");
        assertEquals(PaymentStatus.CANCELLED, pending.getStatus());
        var completed = payment(PaymentStatus.COMPLETED);
        service.handlePaymentCanceled("pi_local_test");
        assertEquals(PaymentStatus.COMPLETED, completed.getStatus());
    }

    @Test void amountsAreConvertedToKurusWithoutTruncation() {
        assertEquals(8000L, PaymentService.toMinorUnits(new BigDecimal("80")));
        assertEquals(1999L, PaymentService.toMinorUnits(new BigDecimal("19.99")));
        assertEquals(1999L, PaymentService.toMinorUnits(new BigDecimal("19.990")));
        assertThrows(com.lms.paymentservice.exception.PaymentFailedException.class,
                () -> PaymentService.toMinorUnits(new BigDecimal("19.999")));
    }

    @Test void repeatedCheckoutReusesTheUnpaidIntentInsteadOfCreatingAnother() throws Exception {
        UUID courseId = UUID.randomUUID(); UUID studentId = UUID.randomUUID();
        when(courses.getCoursePrice(courseId)).thenReturn(new CoursePriceResult(true,
                new CoursePriceResponse(courseId, "Test Course", null, "Instructor",
                        new BigDecimal("100.00"), new BigDecimal("80.00"), "PUBLISHED")));
        var existing = Payment.builder().id(UUID.randomUUID()).studentId(studentId).courseId(courseId)
                .amount(new BigDecimal("80.00")).courseTitle("Test Course")
                .stripePaymentIntentId("pi_existing").status(PaymentStatus.PENDING).build();
        when(payments.findFirstByStudentIdAndCourseIdAndStatusOrderByCreatedAtDesc(
                studentId, courseId, PaymentStatus.PENDING)).thenReturn(Optional.of(existing));
        var intent = new PaymentIntent(); intent.setId("pi_existing"); intent.setClientSecret("existing-secret");
        intent.setStatus("requires_payment_method"); intent.setAmount(8000L);
        try (var stripe = mockStatic(PaymentIntent.class)) {
            stripe.when(() -> PaymentIntent.retrieve("pi_existing")).thenReturn(intent);
            var request = new CreatePaymentIntentRequest(); request.setCourseId(courseId);
            var response = service.createPaymentIntent(request, studentId);
            assertEquals(existing.getId(), response.getPaymentId());
            assertEquals("existing-secret", response.getClientSecret());
            stripe.verify(() -> PaymentIntent.create(any(PaymentIntentCreateParams.class), any(RequestOptions.class)),
                    never());
        }
        verifyNoInteractions(fraud);
        verify(payments, never()).save(any());
    }

    @Test void checkoutIsRefusedWhileAPreviousPaymentIsStillProcessing() {
        UUID courseId = UUID.randomUUID(); UUID studentId = UUID.randomUUID();
        when(courses.getCoursePrice(courseId)).thenReturn(new CoursePriceResult(true,
                new CoursePriceResponse(courseId, "Test Course", null, "Instructor",
                        new BigDecimal("80.00"), new BigDecimal("80.00"), "PUBLISHED")));
        var existing = Payment.builder().id(UUID.randomUUID()).studentId(studentId).courseId(courseId)
                .amount(new BigDecimal("80.00")).stripePaymentIntentId("pi_busy").status(PaymentStatus.PENDING).build();
        when(payments.findFirstByStudentIdAndCourseIdAndStatusOrderByCreatedAtDesc(
                studentId, courseId, PaymentStatus.PENDING)).thenReturn(Optional.of(existing));
        var intent = new PaymentIntent(); intent.setId("pi_busy"); intent.setStatus("processing");
        try (var stripe = mockStatic(PaymentIntent.class)) {
            stripe.when(() -> PaymentIntent.retrieve("pi_busy")).thenReturn(intent);
            var request = new CreatePaymentIntentRequest(); request.setCourseId(courseId);
            assertThrows(com.lms.paymentservice.exception.PaymentFailedException.class,
                    () -> service.createPaymentIntent(request, studentId));
        }
        assertEquals(PaymentStatus.PENDING, existing.getStatus());
    }
}
