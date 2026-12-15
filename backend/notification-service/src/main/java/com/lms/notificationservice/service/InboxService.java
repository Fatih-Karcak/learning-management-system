package com.lms.notificationservice.service;

import com.lms.notificationservice.client.UserClient;
import com.lms.notificationservice.event.PlatformNotice;
import java.util.*;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.thymeleaf.context.Context;
import tools.jackson.databind.ObjectMapper;

@Service
@RequiredArgsConstructor
public class InboxService {

    private final JdbcTemplate jdbc;
    private final ObjectMapper json;
    private final UserClient users;
    private final EmailService mail;

    @Value("${app.frontend-base-url:${app.public-base-url}}")
    private String frontend;

    /**
     * False when no real mail transport is configured. Deliveries are then recorded as
     * EMAIL_DISABLED instead of SENT, so nothing claims an e-mail went out.
     */
    @Value("${notification.mail.enabled:true}")
    private boolean mailEnabled;

    /** Deadline reminders: the inbox entry waits for the recipient's reminder preference. */
    static boolean reminder(String kind) {
        return kind != null && kind.startsWith("DEADLINE_") && !"DEADLINE_EXTENDED".equals(kind);
    }

    private void addToInbox(PlatformNotice notice) {
        jdbc.update(
            "insert into notification_inbox(id,user_id,subject,message,path,kind,params) values(?,?,?,?,?,?,?) on conflict do nothing",
            notice.id(),
            notice.recipientId(),
            notice.subject(),
            notice.message(),
            notice.path(),
            notice.kind(),
            notice.params() == null || notice.params().isEmpty() ? null : json.writeValueAsString(notice.params())
        );
    }

    /** The message of an e-mail, with any due date spelled out in the recipient's own time zone. */
    static String emailMessage(PlatformNotice e, String zone) {
        Object due = e.params() == null ? null : e.params().get("dueAt");
        if (due == null) return e.message();
        java.time.ZoneId id;
        try {
            id = java.time.ZoneId.of(zone == null || zone.isBlank() ? "Europe/Istanbul" : zone);
        } catch (java.time.DateTimeException ex) {
            id = java.time.ZoneId.of("Europe/Istanbul");
        }
        try {
            var local = java.time.Instant.parse(due.toString()).atZone(id);
            String lesson = String.valueOf(e.params().getOrDefault("lesson", ""));
            return (lesson.isBlank() ? "" : lesson + "\n") +
                "Son tarih: " +
                local.format(java.time.format.DateTimeFormatter.ofPattern("dd.MM.yyyy HH:mm")) +
                " (" + id.getId() + ")";
        } catch (java.time.format.DateTimeParseException ex) {
            return e.message();
        }
    }

    @KafkaListener(
        topics = "platform-notices",
        groupId = "notification-service",
        containerFactory = "platformNoticeFactory"
    )
    @Transactional
    public void receive(PlatformNotice notice) {
        if (notice.id() == null || notice.recipientId() == null) throw new IllegalArgumentException(
            "Bildirim alıcısı eksik"
        );
        int created = jdbc.update(
            "insert into notification_deliveries(id,recipient_id,payload) values(?,?,?) on conflict do nothing",
            notice.id(),
            notice.recipientId(),
            json.writeValueAsString(notice)
        );
        if (created == 0) return;
        if (!"SECURITY".equals(notice.kind()) && !reminder(notice.kind())) addToInbox(notice);
    }

    @Scheduled(fixedDelayString = "${notification.delivery-delay:5000}")
    @Transactional
    public void deliver() {
        for (var row : jdbc.queryForList(
            "select * from notification_deliveries where status in('PENDING','RETRY') and next_attempt_at<=now() order by created_at limit 20 for update skip locked"
        )) {
            try {
                var e = json.readValue((String) row.get("payload"), PlatformNotice.class);
                var result = users.getUserById(e.recipientId());
                if (result == null || result.data() == null) throw new IllegalStateException(
                    "Kullanıcıya ulaşılamadı"
                );
                String zone = null;
                if (!"SECURITY".equals(e.kind())) {
                    var prefs = users.preferences(e.recipientId());
                    if (prefs == null || prefs.data() == null) throw new IllegalStateException(
                        "Bildirim tercihlerine ulaşılamadı"
                    );
                    zone = prefs.data().timeZone();
                    if (reminder(e.kind())) {
                        // A reminder the student turned off is dropped entirely: no inbox entry, no e-mail.
                        if (Boolean.FALSE.equals(prefs.data().deadlineReminders())) {
                            jdbc.update(
                                "update notification_deliveries set status='SKIPPED',payload='{}' where id=?",
                                e.id()
                            );
                            continue;
                        }
                        addToInbox(e);
                    }
                    if (
                        !prefs.data().learningEmails() ||
                        ("ANNOUNCEMENT".equals(e.kind()) && !prefs.data().announcements())
                    ) {
                        jdbc.update(
                            "update notification_deliveries set status='SKIPPED',payload='{}' where id=?",
                            e.id()
                        );
                        continue;
                    }
                }
                String path = e.path() == null ? "/notifications" : e.path();
                if (!path.startsWith("/") || path.startsWith("//")) path = "/notifications";
                String url = frontend.replaceAll("/+$", "") + path;
                if (e.token() != null) url +=
                    "?token=" +
                    java.net.URLEncoder.encode(e.token(), java.nio.charset.StandardCharsets.UTF_8);
                if (!mailEnabled) {
                    jdbc.update(
                        "update notification_deliveries set status='EMAIL_DISABLED',payload='{}' where id=?",
                        e.id()
                    );
                    continue;
                }
                var ctx = new Context();
                ctx.setVariable("subject", e.subject());
                ctx.setVariable("message", emailMessage(e, zone));
                ctx.setVariable("url", url);
                mail.sendHtmlEmail(result.data().email(), e.subject(), "platform-notice", ctx);
                jdbc.update(
                    "update notification_deliveries set status='SENT',payload='{}',last_error=null,attempts=attempts+1 where id=?",
                    e.id()
                );
            } catch (Exception e) {
                jdbc.update(
                    "update notification_deliveries set status=case when attempts>=4 then 'FAILED' else 'RETRY' end,attempts=attempts+1,next_attempt_at=now()+interval '2 minutes',last_error=? where id=?",
                    e.getClass().getSimpleName(),
                    row.get("id")
                );
            }
        }
        jdbc.update(
            "delete from notification_deliveries where status in('SENT','SKIPPED','EMAIL_DISABLED') and created_at<now()-interval '30 days'"
        );
    }

    /** Notification kinds grouped into the categories the inbox can be filtered by. */
    static final Map<String, List<String>> CATEGORIES = Map.of(
        "ASSESSMENTS",
        List.of(
            "ASSIGNMENT_GRADED",
            "ASSIGNMENT_SUBMITTED",
            "DEADLINE_DUE_SOON",
            "DEADLINE_FINAL",
            "DEADLINE_OVERDUE",
            "DEADLINE_EXTENDED"
        ),
        "COURSES", List.of("ANNOUNCEMENT", "COURSE_PUBLISHED"),
        "DISCUSSIONS", List.of("QUESTION_REPLY")
    );

    public record InboxPage(
        List<Map<String, Object>> content,
        int page,
        int size,
        long totalElements,
        int totalPages,
        long unread
    ) {}

    public InboxPage inbox(UUID user, int page, int size, boolean unreadOnly, String category) {
        int safeSize = Math.min(50, Math.max(1, size));
        int safePage = Math.max(0, page);
        var where = new StringBuilder(" where user_id=?");
        var args = new ArrayList<Object>(List.of(user));
        if (unreadOnly) where.append(" and read_at is null");
        if (category != null && !category.isBlank() && !"ALL".equals(category)) {
            var kinds = CATEGORIES.get(category);
            if ("OTHER".equals(category)) {
                var known = CATEGORIES.values().stream().flatMap(List::stream).toList();
                where.append(" and kind not in (").append(String.join(",", Collections.nCopies(known.size(), "?"))).append(")");
                args.addAll(known);
            } else if (kinds == null) throw new IllegalArgumentException("Geçersiz bildirim kategorisi");
            else {
                where.append(" and kind in (").append(String.join(",", Collections.nCopies(kinds.size(), "?"))).append(")");
                args.addAll(kinds);
            }
        }
        long total = jdbc.queryForObject("select count(*) from notification_inbox" + where, Long.class, args.toArray());
        var pageArgs = new ArrayList<>(args);
        pageArgs.add(safeSize);
        pageArgs.add((long) safePage * safeSize);
        var rows = jdbc.queryForList(
            "select id,subject,message,path,kind,params,read_at,created_at from notification_inbox" +
                where +
                " order by created_at desc,id limit ? offset ?",
            pageArgs.toArray()
        );
        for (var row : rows) {
            Object params = row.get("params");
            row.put("params", params == null ? null : json.readValue(params.toString(), Map.class));
        }
        return new InboxPage(
            rows,
            safePage,
            safeSize,
            total,
            (int) Math.ceil(total / (double) safeSize),
            unreadCount(user)
        );
    }

    public long unreadCount(UUID user) {
        Long count = jdbc.queryForObject(
            "select count(*) from notification_inbox where user_id=? and read_at is null",
            Long.class,
            user
        );
        return count == null ? 0 : count;
    }

    public void read(UUID user, UUID id) {
        jdbc.update(
            "update notification_inbox set read_at=coalesce(read_at,now()) where id=? and user_id=?",
            id,
            user
        );
    }

    public int readAll(UUID user) {
        return jdbc.update(
            "update notification_inbox set read_at=now() where user_id=? and read_at is null",
            user
        );
    }

    public List<Map<String, Object>> failures() {
        return jdbc.queryForList(
            "select id,recipient_id,status,attempts,last_error,created_at from notification_deliveries where status in('FAILED','RETRY') order by created_at desc limit 100"
        );
    }

    public void retry(UUID id) {
        jdbc.update(
            "update notification_deliveries set status='RETRY',attempts=0,next_attempt_at=now() where id=? and status='FAILED'",
            id
        );
    }
}
