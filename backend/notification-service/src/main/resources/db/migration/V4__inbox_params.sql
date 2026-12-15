-- Structured values behind a notice (lesson title, score, due date…), so the
-- inbox can render it in the reader's language. NULL for older notices, which
-- keep showing their stored Turkish text.
ALTER TABLE notification_inbox ADD COLUMN params TEXT;
