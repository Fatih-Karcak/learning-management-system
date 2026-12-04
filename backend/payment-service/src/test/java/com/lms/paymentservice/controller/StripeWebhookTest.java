package com.lms.paymentservice.controller;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

import com.lms.paymentservice.config.StripeConfig;
import com.lms.paymentservice.service.PaymentService;
import com.stripe.net.Webhook;
import org.junit.jupiter.api.Test;

class StripeWebhookTest {

    private static final String SECRET = "whsec_unit_test_only";

    private final PaymentService payments = mock(PaymentService.class);
    private final WebhookController controller;

    StripeWebhookTest() {
        var config = mock(StripeConfig.class);
        when(config.getWebhookSecret()).thenReturn(SECRET);
        controller = new WebhookController(payments, config);
    }

    @Test
    void successFromAnotherApiVersionStillUnlocksTheCourse() throws Exception {
        var response = deliver(event("payment_intent.succeeded", "2000-01-01",
                "{\"id\":\"pi_1\",\"object\":\"payment_intent\",\"amount\":8000,\"amount_received\":8000,"
                        + "\"currency\":\"try\",\"latest_charge\":\"ch_1\",\"status\":\"succeeded\"}"));
        assertEquals(200, response.getStatusCode().value());
        verify(payments).handlePaymentSucceeded("pi_1", "ch_1", null, 8000L, "try");
    }

    @Test
    void undecodablePaymentEventIsRetriedInsteadOfAcknowledged() throws Exception {
        var response = deliver(event("payment_intent.succeeded", "2000-01-01",
                "{\"id\":\"ch_1\",\"object\":\"charge\",\"amount\":8000}"));
        assertEquals(500, response.getStatusCode().value());
        verifyNoInteractions(payments);
    }

    @Test
    void canceledIntentIsRecorded() throws Exception {
        var response = deliver(event("payment_intent.canceled", null,
                "{\"id\":\"pi_2\",\"object\":\"payment_intent\",\"amount\":8000,\"currency\":\"try\",\"status\":\"canceled\"}"));
        assertEquals(200, response.getStatusCode().value());
        verify(payments).handlePaymentCanceled("pi_2");
    }

    @Test
    void unrelatedEventsAreAcknowledged() throws Exception {
        var response = deliver(event("customer.created", null, "{\"id\":\"cus_1\",\"object\":\"customer\"}"));
        assertEquals(200, response.getStatusCode().value());
        verifyNoInteractions(payments);
    }

    @Test
    void forgedSignatureIsRejected() {
        var response = controller.handleStripeWebhook(
                event("payment_intent.succeeded", null, "{\"id\":\"pi_3\",\"object\":\"payment_intent\"}"),
                "t=1,v1=forged");
        assertEquals(400, response.getStatusCode().value());
        verifyNoInteractions(payments);
    }

    private org.springframework.http.ResponseEntity<String> deliver(String payload) throws Exception {
        long timestamp = System.currentTimeMillis() / 1000;
        String signature = Webhook.Util.computeHmacSha256(SECRET, timestamp + "." + payload);
        return controller.handleStripeWebhook(payload, "t=" + timestamp + ",v1=" + signature);
    }

    private static String event(String type, String apiVersion, String object) {
        String version = apiVersion == null ? com.stripe.Stripe.API_VERSION : apiVersion;
        return "{\"id\":\"evt_1\",\"object\":\"event\",\"type\":\"" + type + "\",\"api_version\":\"" + version
                + "\",\"data\":{\"object\":" + object + "}}";
    }
}
