package com.lms.apigateway.filter;

import static org.junit.jupiter.api.Assertions.*;

import com.lms.apigateway.filter.RateLimitFilter.Route;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicLong;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.*;

class LearningRateLimitTest {

    private static final String PLAYBACK = "/api/v1/progress/e1/lesson/l1/playback";

    @Test
    void routesAreClassifiedByWhatTheyCost() {
        assertEquals(Route.AUTH, RateLimitFilter.classify("POST", "/api/v1/auth/login"));
        assertEquals(Route.READ, RateLimitFilter.classify("GET", "/api/v1/auth/verify-email"));
        assertEquals(Route.TELEMETRY, RateLimitFilter.classify("POST", PLAYBACK));
        assertEquals(Route.STREAM, RateLimitFilter.classify("GET", "/api/v1/media/abc/segments/master0.ts"));
        assertEquals(Route.WRITE, RateLimitFilter.classify("POST", "/api/v1/media/upload"));
        assertEquals(Route.EXPORT, RateLimitFilter.classify("GET", "/api/v1/courses/assessments/grading/export"));
        assertEquals(Route.WRITE, RateLimitFilter.classify("PUT", "/api/v1/notifications/inbox/read-all"));
        assertEquals(Route.READ, RateLimitFilter.classify("GET", "/api/v1/courses/mine"));
    }

    @Test
    void studentsOnSameNetworkHaveSeparateRequestBudgets() throws Exception {
        var filter = new RateLimitFilter(new AtomicLong(1_000_000)::get);
        String student = UUID.randomUUID().toString();
        for (int i = 0; i < Route.TELEMETRY.capacity; i++)
            assertEquals(200, request(filter, "POST", PLAYBACK, student, "192.0.2.1"));
        assertEquals(429, request(filter, "POST", PLAYBACK, student, "192.0.2.1"));
        assertEquals(200, request(filter, "POST", PLAYBACK, UUID.randomUUID().toString(), "192.0.2.1"));
    }

    @Test
    void watchingAVideoDoesNotUseUpTheBudgetForNavigation() throws Exception {
        var filter = new RateLimitFilter(new AtomicLong(1_000_000)::get);
        String student = UUID.randomUUID().toString();
        for (int i = 0; i < Route.STREAM.capacity; i++)
            assertEquals(200, request(filter, "GET", "/api/v1/media/v/segments/master" + i + ".ts", student, "192.0.2.1"));
        assertEquals(429, request(filter, "GET", "/api/v1/media/v/segments/x.ts", student, "192.0.2.1"));
        assertEquals(200, request(filter, "GET", "/api/v1/courses/mine", student, "192.0.2.1"));
        assertEquals(200, request(filter, "POST", "/api/v1/courses/c/reviews", student, "192.0.2.1"));
    }

    @Test
    void burstsPassAndTheBudgetRefillsOverTime() throws Exception {
        var now = new AtomicLong(1_000_000);
        var filter = new RateLimitFilter(now::get);
        String student = UUID.randomUUID().toString();
        for (int i = 0; i < Route.READ.capacity; i++)
            assertEquals(200, request(filter, "GET", "/api/v1/courses", student, "192.0.2.1"));
        assertEquals(429, request(filter, "GET", "/api/v1/courses", student, "192.0.2.1"));
        now.addAndGet(1_000); // READ refills 300/min: five more requests a second
        for (int i = 0; i < 5; i++)
            assertEquals(200, request(filter, "GET", "/api/v1/courses", student, "192.0.2.1"));
        assertEquals(429, request(filter, "GET", "/api/v1/courses", student, "192.0.2.1"));
    }

    @Test
    void signInAttemptsAreLimitedPerAddressEvenWithAUserHeader() throws Exception {
        var filter = new RateLimitFilter(new AtomicLong(1_000_000)::get);
        for (int i = 0; i < Route.AUTH.capacity; i++)
            assertEquals(200, request(filter, "POST", "/api/v1/auth/login", UUID.randomUUID().toString(), "198.51.100.7"));
        assertEquals(429, request(filter, "POST", "/api/v1/auth/login", null, "198.51.100.7"));
        assertEquals(200, request(filter, "POST", "/api/v1/auth/login", null, "198.51.100.8"));
        assertEquals(200, request(filter, "GET", "/api/v1/courses", null, "198.51.100.7"));
    }

    @Test
    void exportsHaveASmallBudget() throws Exception {
        var filter = new RateLimitFilter(new AtomicLong(1_000_000)::get);
        String teacher = UUID.randomUUID().toString();
        for (int i = 0; i < Route.EXPORT.capacity; i++)
            assertEquals(200, request(filter, "GET", "/api/v1/courses/assessments/grading/export", teacher, "192.0.2.9"));
        assertEquals(429, request(filter, "GET", "/api/v1/courses/assessments/grading/export", teacher, "192.0.2.9"));
    }

    @Test
    void idleClientsAreEvicted() throws Exception {
        var now = new AtomicLong(1_000_000);
        var filter = new RateLimitFilter(now::get);
        for (int i = 0; i < 50; i++) request(filter, "GET", "/api/v1/courses", null, "203.0.113." + i);
        assertEquals(50, filter.trackedClients());
        now.addAndGet(11 * 60_000);
        request(filter, "GET", "/api/v1/courses", null, "203.0.113.200");
        assertEquals(1, filter.trackedClients());
    }

    @Test
    void rejectedRequestsTellClientsWhenToRetry() throws Exception {
        var filter = new RateLimitFilter(new AtomicLong(1_000_000)::get);
        for (int i = 0; i < Route.WRITE.capacity; i++) request(filter, "POST", "/api/v1/x", null, "192.0.2.50");
        var request = new MockHttpServletRequest("POST", "/api/v1/x");
        request.setRemoteAddr("192.0.2.50");
        var response = new MockHttpServletResponse();
        filter.doFilter(request, response, new MockFilterChain());
        assertEquals(429, response.getStatus());
        assertEquals("1", response.getHeader("Retry-After"));
        assertEquals("0", response.getHeader("X-RateLimit-Remaining"));
        assertTrue(response.getContentAsString().contains("\"code\":\"RATE_LIMITED\""));
    }

    private int request(RateLimitFilter filter, String method, String path, String user, String address) throws Exception {
        var request = new MockHttpServletRequest(method, path);
        request.setRemoteAddr(address);
        if (user != null) request.addHeader("X-User-Id", user);
        var response = new MockHttpServletResponse();
        filter.doFilter(request, response, new MockFilterChain());
        return response.getStatus();
    }
}
