package com.lms.apigateway.filter;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentMap;
import java.util.concurrent.atomic.AtomicLong;
import java.util.function.LongSupplier;
import java.util.regex.Pattern;

/**
 * Token-bucket rate limiting per client and per kind of route.
 *
 * <p>A single shared window made video streaming (an HLS segment every few seconds plus a progress
 * heartbeat) and ordinary navigation compete for one budget, while sign-in attempts got the same
 * generous budget as reading a course page. Each route class now has its own bucket: a bucket
 * holds {@code capacity} requests, so short bursts during navigation pass, and refills at
 * {@code perMinute}, which is the sustained rate a client can keep up.
 *
 * <p>Signed-in users are keyed by the user id that {@link GatewayAuthFilter} (order 1) set from a
 * verified token, so students sharing a classroom network do not use up each other's budget.
 * Anonymous requests are keyed by client address, which {@code server.forward-headers-strategy}
 * resolves from the trusted proxy. Sign-in, registration and password recovery are always keyed
 * by address: they are the endpoints worth guessing against, and per-account lockout in
 * user-service covers the other direction.
 */
@Component
@Order(2)
public class RateLimitFilter extends OncePerRequestFilter {

    /** Route classes with their burst capacity and sustained refill per minute. */
    enum Route {
        /** Credential endpoints, per address. Generous enough for a classroom signing in at once. */
        AUTH(40, 30),
        /** Bulk data exports (CSV, personal data): expensive to build, rarely needed twice. */
        EXPORT(5, 6),
        /** Video manifests, segments and protected files: an HLS player asks every few seconds. */
        STREAM(120, 300),
        /** Playback/progress heartbeats sent while a lesson plays. */
        TELEMETRY(30, 60),
        /** Other changes (submissions, edits, messages). */
        WRITE(60, 60),
        /** Reading pages and lists. */
        READ(200, 300);

        final int capacity;
        final int perMinute;

        Route(int capacity, int perMinute) {
            this.capacity = capacity;
            this.perMinute = perMinute;
        }
    }

    private static final Pattern AUTH_PATH = Pattern.compile(
        "^/api/v1/auth/(login|register|forgot-password|reset-password|resend-verification|refresh)$"
    );
    private static final Pattern TELEMETRY_PATH = Pattern.compile(
        "^/api/v1/progress/[^/]+/lesson/[^/]+/playback$|^/api/v1/progress/lesson/playback$"
    );
    private static final long IDLE_MS = 10 * 60_000;

    private final ConcurrentMap<String, Bucket> buckets = new ConcurrentHashMap<>();
    private final AtomicLong lastSweep = new AtomicLong();
    private final LongSupplier clock;

    public RateLimitFilter() {
        this(System::currentTimeMillis);
    }

    RateLimitFilter(LongSupplier clock) {
        this.clock = clock;
    }

    static Route classify(String method, String path) {
        if (path.contains("/export")) return Route.EXPORT;
        if ("POST".equals(method) && AUTH_PATH.matcher(path).matches()) return Route.AUTH;
        if (TELEMETRY_PATH.matcher(path).matches()) return Route.TELEMETRY;
        boolean read = "GET".equals(method) || "HEAD".equals(method);
        if (read && path.startsWith("/api/v1/media/")) return Route.STREAM;
        return read ? Route.READ : Route.WRITE;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request,
                                    HttpServletResponse response,
                                    FilterChain filterChain)
            throws ServletException, IOException {
        Route route = classify(request.getMethod(), request.getRequestURI());
        String userId = request.getHeader("X-User-Id");
        String client = userId == null || route == Route.AUTH
            ? "ip:" + request.getRemoteAddr()
            : "user:" + userId;
        long now = clock.getAsLong();
        sweepIdleClients(now);

        Bucket bucket = buckets.computeIfAbsent(client + "|" + route, k -> new Bucket(route, now));
        long waitMs = bucket.take(now);
        response.setHeader("X-RateLimit-Limit", String.valueOf(route.capacity));
        response.setHeader("X-RateLimit-Remaining", String.valueOf(bucket.remaining()));
        if (waitMs > 0) {
            long retryAfter = Math.max(1, (waitMs + 999) / 1000);
            response.setStatus(429);
            response.setHeader("Retry-After", String.valueOf(retryAfter));
            response.setContentType("application/json");
            response.setCharacterEncoding(StandardCharsets.UTF_8.name());
            response.getWriter().write(
                "{\"success\":false,\"code\":\"RATE_LIMITED\",\"retryAfterSeconds\":" + retryAfter +
                    ",\"message\":\"Çok fazla istek, lütfen biraz sonra tekrar deneyin\"}"
            );
            return;
        }
        filterChain.doFilter(request, response);
    }

    /** Drops buckets that have been idle long enough to be full again; at most once a minute. */
    private void sweepIdleClients(long now) {
        long previous = lastSweep.get();
        if (now - previous < 60_000 || !lastSweep.compareAndSet(previous, now)) return;
        buckets.entrySet().removeIf(entry -> entry.getValue().idleSince(now) > IDLE_MS);
    }

    int trackedClients() {
        return buckets.size();
    }

    static final class Bucket {
        private final Route route;
        private double tokens;
        private long updated;

        Bucket(Route route, long now) {
            this.route = route;
            this.tokens = route.capacity;
            this.updated = now;
        }

        /** Takes one token; returns 0, or how long until one is available. */
        synchronized long take(long now) {
            refill(now);
            if (tokens >= 1) {
                tokens -= 1;
                return 0;
            }
            return (long) Math.ceil((1 - tokens) * 60_000d / route.perMinute);
        }

        synchronized int remaining() {
            return (int) Math.floor(tokens);
        }

        synchronized long idleSince(long now) {
            return now - updated;
        }

        private void refill(long now) {
            if (now > updated) {
                tokens = Math.min(route.capacity, tokens + (now - updated) * route.perMinute / 60_000d);
                updated = now;
            }
        }
    }
}
