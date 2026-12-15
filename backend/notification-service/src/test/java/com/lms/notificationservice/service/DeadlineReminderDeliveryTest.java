package com.lms.notificationservice.service;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import com.lms.notificationservice.client.UserClient;
import com.lms.notificationservice.dto.response.UserInfoResponse;
import com.lms.notificationservice.dto.response.UserInfoResult;
import com.lms.notificationservice.event.PlatformNotice;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.util.ReflectionTestUtils;
import tools.jackson.databind.ObjectMapper;

/** Reminder notices respect the student's preferences and never claim an unsent e-mail. */
class DeadlineReminderDeliveryTest {

    final JdbcTemplate jdbc = mock(JdbcTemplate.class);
    final ObjectMapper json = new ObjectMapper();
    final UserClient users = mock(UserClient.class);
    final EmailService mail = mock(EmailService.class);
    final InboxService service = new InboxService(jdbc, json, users, mail);
    final UUID student = UUID.randomUUID();

    InboxServiceFixture fixture(String kind, Boolean reminders, boolean emails) {
        var notice = new PlatformNotice(
            UUID.randomUUID(),
            student,
            UUID.randomUUID(),
            "Ödev teslimine az kaldı",
            "Ödev 1 · Python",
            "/learn/e?lesson=l",
            kind,
            null,
            Map.of("lesson", "Ödev 1", "dueAt", "2026-12-15T21:00:00Z")
        );
        Map<String, Object> row = new HashMap<>();
        row.put("id", notice.id());
        row.put("payload", json.writeValueAsString(notice));
        when(jdbc.queryForList(contains("from notification_deliveries"))).thenReturn(List.of(row));
        when(users.getUserById(student)).thenReturn(
            new UserInfoResult(true, "", new UserInfoResponse(student, "deniz@example.test", "Deniz", "Y"))
        );
        when(users.preferences(student)).thenReturn(
            new UserClient.PreferencesResult(
                true,
                new UserClient.Preferences(emails, true, 60, reminders, "America/New_York")
            )
        );
        ReflectionTestUtils.setField(service, "frontend", "https://learn.example");
        ReflectionTestUtils.setField(service, "mailEnabled", true);
        return new InboxServiceFixture(notice);
    }

    record InboxServiceFixture(PlatformNotice notice) {}

    @Test
    void remindersWaitForThePreferenceBeforeReachingTheInbox() {
        var f = fixture("DEADLINE_FINAL", true, true);
        service.receive(f.notice());
        when(jdbc.update(contains("notification_deliveries(id"), any(), any(), any())).thenReturn(1);
        service.receive(f.notice());
        verify(jdbc, never()).update(contains("notification_inbox"), any(Object[].class));
    }

    @Test
    void turnedOffRemindersAreDroppedEntirely() {
        fixture("DEADLINE_DUE_SOON", false, true);
        service.deliver();
        verify(jdbc, never()).update(contains("notification_inbox"), any(Object[].class));
        verify(jdbc).update(contains("status='SKIPPED'"), any(Object[].class));
        verifyNoInteractions(mail);
    }

    @Test
    void enabledRemindersReachTheInboxAndMailInTheStudentsTimeZone() {
        fixture("DEADLINE_FINAL", true, true);
        service.deliver();
        verify(jdbc).update(contains("insert into notification_inbox"), any(Object[].class));
        var context = org.mockito.ArgumentCaptor.forClass(org.thymeleaf.context.Context.class);
        verify(mail).sendHtmlEmail(eq("deniz@example.test"), anyString(), eq("platform-notice"), context.capture());
        String message = (String) context.getValue().getVariable("message");
        assertTrue(message.contains("15.12.2026 16:00"), message);
        assertTrue(message.contains("America/New_York"), message);
    }

    @Test
    void remindersWithoutEmailConsentStillReachTheInbox() {
        fixture("DEADLINE_FINAL", true, false);
        service.deliver();
        verify(jdbc).update(contains("insert into notification_inbox"), any(Object[].class));
        verifyNoInteractions(mail);
    }

    @Test
    void withoutAMailTransportNothingIsMarkedSent() {
        fixture("DEADLINE_FINAL", true, true);
        ReflectionTestUtils.setField(service, "mailEnabled", false);
        service.deliver();
        verifyNoInteractions(mail);
        verify(jdbc).update(contains("EMAIL_DISABLED"), any(Object[].class));
        verify(jdbc, never()).update(contains("status='SENT'"), any(Object[].class));
    }

    @Test
    void anInvalidZoneFallsBackToThePlatformDefault() {
        var notice = new PlatformNotice(
            UUID.randomUUID(), student, null, "s", "m", "/", "DEADLINE_FINAL", null,
            Map.of("dueAt", "2026-12-15T21:00:00Z")
        );
        assertTrue(InboxService.emailMessage(notice, "Mars/Base").contains("16.12.2026 00:00 (Europe/Istanbul)"));
        assertEquals("m", InboxService.emailMessage(new PlatformNotice(UUID.randomUUID(), student, null, "s", "m", "/", "X", null), null));
    }
}
