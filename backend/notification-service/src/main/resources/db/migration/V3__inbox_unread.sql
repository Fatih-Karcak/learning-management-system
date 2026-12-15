-- Fast unread badge: the partial index only holds unread rows.
CREATE INDEX idx_inbox_unread ON notification_inbox(user_id) WHERE read_at IS NULL;
CREATE INDEX idx_inbox_user_kind ON notification_inbox(user_id, kind, created_at DESC);
