package com.lms.paymentservice.controller;

import com.lms.paymentservice.config.StripeConfig;
import com.lms.paymentservice.service.PaymentService;
import com.stripe.exception.EventDataObjectDeserializationException;
import com.stripe.exception.SignatureVerificationException;
import com.stripe.model.Event;
import com.stripe.model.EventDataObjectDeserializer;
import com.stripe.model.PaymentIntent;
import com.stripe.model.StripeObject;
import com.stripe.net.Webhook;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.Set;

@Slf4j
@RestController
@RequestMapping("/api/v1/webhooks")
@RequiredArgsConstructor
public class WebhookController {

    private static final Set<String> HANDLED_EVENTS = Set.of(
            "payment_intent.succeeded", "payment_intent.payment_failed", "payment_intent.canceled");

    private final PaymentService paymentService;
    private final StripeConfig stripeConfig;

    @PostMapping("/stripe")
    public ResponseEntity<String> handleStripeWebhook(
            @RequestBody String payload,
            @RequestHeader("Stripe-Signature") String sigHeader) {

        Event event;

        try {
            event = Webhook.constructEvent(
                    payload, sigHeader, stripeConfig.getWebhookSecret());
        } catch (SignatureVerificationException e) {
            log.warn("Geçersiz Stripe webhook imzası");
            return ResponseEntity.badRequest().body("Geçersiz imza");
        }

        log.info("Stripe webhook alındı: {}", event.getType());

        if (!HANDLED_EVENTS.contains(event.getType())) {
            log.debug("İşlenmeyen webhook tipi: {}", event.getType());
            return ResponseEntity.ok("OK");
        }

        // API sürümü uyuşmadığında getObject() boş döner. Bu durumda olayı 200 ile yutmak,
        // tahsil edilmiş bir ödemenin kursu hiç açmaması demektir; Stripe'ın tekrar denemesi için 500 dönülür.
        PaymentIntent intent = paymentIntent(event);
        if (intent == null) {
            log.error("Stripe olayı çözümlenemedi: id={} type={} apiVersion={}",
                    event.getId(), event.getType(), event.getApiVersion());
            return ResponseEntity.internalServerError().body("Olay işlenemedi");
        }

        switch (event.getType()) {
            case "payment_intent.succeeded" -> paymentService.handlePaymentSucceeded(
                    intent.getId(), intent.getLatestCharge(), null,
                    intent.getAmountReceived() != null && intent.getAmountReceived() > 0
                            ? intent.getAmountReceived() : intent.getAmount(),
                    intent.getCurrency());
            case "payment_intent.payment_failed" -> {
                String failureMsg = intent.getLastPaymentError() != null
                        ? intent.getLastPaymentError().getMessage()
                        : "Bilinmeyen hata";
                paymentService.handlePaymentFailed(intent.getId(), failureMsg);
            }
            case "payment_intent.canceled" -> paymentService.handlePaymentCanceled(intent.getId());
            default -> { }
        }

        return ResponseEntity.ok("OK");
    }

    private static PaymentIntent paymentIntent(Event event) {
        EventDataObjectDeserializer deserializer = event.getDataObjectDeserializer();
        StripeObject object = deserializer.getObject().orElse(null);
        if (object == null) {
            try {
                object = deserializer.deserializeUnsafe();
            } catch (EventDataObjectDeserializationException | RuntimeException e) {
                log.warn("Stripe olay verisi okunamadı: {}", e.getMessage());
                return null;
            }
        }
        return object instanceof PaymentIntent intent ? intent : null;
    }
}
