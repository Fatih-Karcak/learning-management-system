package com.lms.apigateway.filter;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.Deque;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentLinkedDeque;
import java.util.concurrent.ConcurrentMap;
import java.util.concurrent.atomic.AtomicLong;
import java.util.function.LongSupplier;

/*
 * Anonim istekler istemci IP'sine göre sınırlanır. Gateway Caddy'nin arkasında
 * çalıştığı için IP, server.forward-headers-strategy=native ile güvenilen iç
 * proxy'nin X-Forwarded-For başlığından çözülür; aksi halde tüm anonim
 * kullanıcılar proxy'nin tek IP'sini ve tek bir kotayı paylaşırdı.
 */
@Component
@Order(2)
public class RateLimitFilter extends OncePerRequestFilter {

    private static final int MAX_REQUESTS = 100;
    private static final long WINDOW_MS = 60_000;

    private final ConcurrentMap<String, Deque<Long>> requestLog = new ConcurrentHashMap<>();
    private final AtomicLong lastSweep = new AtomicLong();
    private final LongSupplier clock;

    public RateLimitFilter() {
        this(System::currentTimeMillis);
    }

    RateLimitFilter(LongSupplier clock) {
        this.clock = clock;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request,
                                    HttpServletResponse response,
                                    FilterChain filterChain)
            throws ServletException, IOException {

        // GatewayAuthFilter (order 1) replaces this header using a verified JWT.
        // Students sharing a classroom/NAT must not consume each other's playback quota.
        String userId = request.getHeader("X-User-Id");
        String clientKey = userId == null ? "ip:" + request.getRemoteAddr() : "user:" + userId;
        long now = clock.getAsLong();
        sweepIdleClients(now);

        Deque<Long> timestamps = requestLog.computeIfAbsent(clientKey, k -> new ConcurrentLinkedDeque<>());

        synchronized (timestamps) {
            while (!timestamps.isEmpty() && now - timestamps.peekFirst() > WINDOW_MS) {
                timestamps.pollFirst();
            }
            if (timestamps.size() >= MAX_REQUESTS) {
                response.setContentType("application/json");
                response.setCharacterEncoding(java.nio.charset.StandardCharsets.UTF_8.name());
                response.setHeader("Retry-After", String.valueOf(
                        Math.max(1, (WINDOW_MS - (now - timestamps.peekFirst())) / 1000)));
                response.setStatus(429);
                response.getWriter().write(
                        "{\"success\":false,\"message\":\"Çok fazla istek, lütfen biraz sonra tekrar deneyin\"}");
                return;
            }
            timestamps.addLast(now);
        }

        filterChain.doFilter(request, response);
    }

    /** Pencere dışında kalan istemcileri en fazla dakikada bir temizler; harita sınırsız büyümez. */
    private void sweepIdleClients(long now) {
        long previous = lastSweep.get();
        if (now - previous < WINDOW_MS || !lastSweep.compareAndSet(previous, now)) return;
        requestLog.entrySet().removeIf(entry -> {
            Deque<Long> timestamps = entry.getValue();
            synchronized (timestamps) {
                Long newest = timestamps.peekLast();
                return newest == null || now - newest > WINDOW_MS;
            }
        });
    }

    int trackedClients() {
        return requestLog.size();
    }
}
