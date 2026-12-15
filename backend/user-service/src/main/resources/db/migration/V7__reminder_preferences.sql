-- Deadline reminders are on by default; time_zone is the IANA zone used when a
-- reminder e-mail states a date (NULL = platform default, Europe/Istanbul).
ALTER TABLE account_preferences ADD COLUMN deadline_reminders BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE account_preferences ADD COLUMN time_zone VARCHAR(64);
