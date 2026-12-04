package com.lms.apigateway.filter;

import static org.junit.jupiter.api.Assertions.*;

import java.util.UUID;
import java.util.concurrent.atomic.AtomicLong;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.*;

class LearningRateLimitTest {

    @Test
    void studentsOnSameNetworkHaveSeparateRequestBudgets() throws Exception {
        var filter = new RateLimitFilter();
        String student = UUID.randomUUID().toString();
        for (int i = 0; i < 100; i++) assertEquals(200, request(filter, student, "192.0.2.1"));
        assertEquals(429, request(filter, student, "192.0.2.1"));
        assertEquals(200, request(filter, UUID.randomUUID().toString(), "192.0.2.1"));
        assertEquals(200, request(filter, null, "192.0.2.1"));
    }

    @Test
    void anonymousVisitorsAreLimitedPerClientAddress() throws Exception {
        var filter = new RateLimitFilter();
        for (int i = 0; i < 100; i++) assertEquals(200, request(filter, null, "198.51.100.7"));
        assertEquals(429, request(filter, null, "198.51.100.7"));
        assertEquals(200, request(filter, null, "198.51.100.8"));
    }

    @Test
    void idleClientsAreEvictedAfterTheWindow() throws Exception {
        var now = new AtomicLong(1_000_000);
        var filter = new RateLimitFilter(now::get);
        for (int i = 0; i < 50; i++) request(filter, null, "203.0.113." + i);
        assertEquals(50, filter.trackedClients());
        now.addAndGet(61_000);
        request(filter, null, "203.0.113.200");
        assertEquals(1, filter.trackedClients());
    }

    @Test
    void rejectedRequestsTellClientsWhenToRetry() throws Exception {
        var filter = new RateLimitFilter();
        for (int i = 0; i < 100; i++) request(filter, null, "192.0.2.50");
        var request = new MockHttpServletRequest("GET", "/api/v1/courses");
        request.setRemoteAddr("192.0.2.50");
        var response = new MockHttpServletResponse();
        filter.doFilter(request, response, new MockFilterChain());
        assertEquals(429, response.getStatus());
        assertNotNull(response.getHeader("Retry-After"));
    }

    private int request(RateLimitFilter filter, String user, String address) throws Exception {
        var request = new MockHttpServletRequest("POST", "/api/v1/progress/lesson/playback");
        request.setRemoteAddr(address);
        if (user != null) request.addHeader("X-User-Id", user);
        var response = new MockHttpServletResponse();
        filter.doFilter(request, response, new MockFilterChain());
        return response.getStatus();
    }
}
