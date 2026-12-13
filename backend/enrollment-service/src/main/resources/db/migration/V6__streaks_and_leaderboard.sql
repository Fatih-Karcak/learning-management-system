-- Study days follow the learners' calendar, not the database server's (usually UTC). Without this,
-- a lesson watched in Istanbul at 01:30 counted towards the previous day and broke daily streaks.
-- Override per database with: ALTER DATABASE <name> SET lms.timezone = 'Europe/Berlin';
CREATE FUNCTION lms_today() RETURNS DATE AS $$
  SELECT (now() AT TIME ZONE COALESCE(NULLIF(current_setting('lms.timezone', true), ''), 'Europe/Istanbul'))::date
$$ LANGUAGE sql STABLE;

ALTER TABLE study_daily ADD COLUMN lessons_completed INT NOT NULL DEFAULT 0 CHECK (lessons_completed >= 0);

-- Watched time and finished lessons both make a day count. Completion is recorded only on the
-- transition to COMPLETED, so re-saving an already completed lesson is not counted twice.
CREATE OR REPLACE FUNCTION track_study_time() RETURNS TRIGGER AS $$
DECLARE delta BIGINT; completed INT; student UUID;
BEGIN
 delta := GREATEST(0, NEW.credited_millis - COALESCE(OLD.credited_millis, 0));
 completed := CASE WHEN NEW.status = 'COMPLETED' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'COMPLETED') THEN 1 ELSE 0 END;
 IF delta > 0 OR completed > 0 THEN
  SELECT student_id INTO student FROM enrollments WHERE id = NEW.enrollment_id;
  INSERT INTO study_daily(student_id, day, watched_millis, lessons_completed)
  VALUES (student, lms_today(), delta, completed)
  ON CONFLICT (student_id, day) DO UPDATE
    SET watched_millis = study_daily.watched_millis + EXCLUDED.watched_millis,
        lessons_completed = study_daily.lessons_completed + EXCLUDED.lessons_completed;
 END IF;
 RETURN NEW;
END; $$ LANGUAGE plpgsql;

-- Lessons finished before this migration count towards streak history on the day they were finished.
INSERT INTO study_daily(student_id, day, watched_millis, lessons_completed)
SELECT e.student_id, p.completed_at::date, 0, COUNT(*)
FROM lesson_progress p JOIN enrollments e ON e.id = p.enrollment_id
WHERE p.status = 'COMPLETED' AND p.completed_at IS NOT NULL
GROUP BY e.student_id, p.completed_at::date
ON CONFLICT (student_id, day) DO UPDATE
  SET lessons_completed = study_daily.lessons_completed + EXCLUDED.lessons_completed;

-- The weekly leaderboard is opt-in and shows only the nickname a learner chose, never their name.
CREATE TABLE leaderboard_profiles (
  student_id UUID PRIMARY KEY,
  display_name VARCHAR(40) NOT NULL,
  visible BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_leaderboard_visible ON leaderboard_profiles(visible) WHERE visible;
