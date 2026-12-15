package com.lms.notificationservice.event;

import java.util.UUID;

public record PlatformNotice(
    UUID id,
    UUID recipientId,
    UUID courseId,
    String subject,
    String message,
    String path,
    String kind,
    String token,
    /**
     * Structured values behind subject and message (lesson title, score, due date…), so the
     * inbox can show the notice in the reader's language. Null on notices from before params.
     */
    java.util.Map<String, Object> params
) {
    public PlatformNotice(
        UUID id,
        UUID recipientId,
        UUID courseId,
        String subject,
        String message,
        String path,
        String kind,
        String token
    ) {
        this(id, recipientId, courseId, subject, message, path, kind, token, null);
    }
}
