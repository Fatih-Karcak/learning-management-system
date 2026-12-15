-- Assessment deadlines. Kept outside the course workspace document on purpose:
-- dates are operational (they change during a running course) and must not
-- require a new admin review. Values are TIMESTAMPTZ so they are stored as
-- absolute instants regardless of the server or session time zone.
CREATE TABLE assessment_deadlines (
    lesson_id  UUID PRIMARY KEY REFERENCES lessons(id) ON DELETE CASCADE,
    course_id  UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    opens_at   TIMESTAMPTZ,
    due_at     TIMESTAMPTZ,
    updated_by UUID NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT assessment_deadline_order CHECK (opens_at IS NULL OR due_at IS NULL OR opens_at < due_at)
);
CREATE INDEX idx_assessment_deadlines_course ON assessment_deadlines(course_id);

-- Optimistic concurrency for grading: every submit and every grade bumps the
-- revision, so a grader working from a stale screen cannot silently overwrite
-- a newer submission or another grader's evaluation.
ALTER TABLE assignment_submissions ADD COLUMN revision INT NOT NULL DEFAULT 0;
ALTER TABLE assignment_submissions ADD COLUMN graded_by UUID;

-- Student grade book and instructor grading queue lookups.
CREATE INDEX idx_assignment_submissions_student ON assignment_submissions(student_id, submitted_at DESC);
CREATE INDEX idx_assignment_submissions_queue ON assignment_submissions(status, submitted_at);
CREATE INDEX idx_quiz_attempts_student ON quiz_attempts(student_id, created_at DESC);
CREATE INDEX idx_lessons_type ON lessons(type);
