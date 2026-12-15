-- Per-student deadline extensions. One row per (assessment, student): the
-- extended due date replaces the course-wide one for that student only. The
-- course-wide row in assessment_deadlines is never touched, so other students
-- keep the original deadline.
CREATE TABLE deadline_extensions (
    lesson_id  UUID NOT NULL REFERENCES assessment_deadlines(lesson_id) ON DELETE CASCADE,
    student_id UUID NOT NULL,
    course_id  UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    due_at     TIMESTAMPTZ NOT NULL,
    student_name VARCHAR(200),
    reason     VARCHAR(500) NOT NULL,
    granted_by UUID NOT NULL,
    granted_by_name VARCHAR(200),
    granted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (lesson_id, student_id)
);
CREATE INDEX idx_deadline_extensions_student ON deadline_extensions(student_id);
CREATE INDEX idx_deadline_extensions_course ON deadline_extensions(course_id);

-- Deadline reminders that have been queued. The primary key makes a reminder
-- idempotent: a restarted or concurrent job inserts with ON CONFLICT DO NOTHING
-- and only enqueues the notice when its own insert won. due_at is part of the
-- key so that moving a deadline (or granting an extension) allows new reminders
-- for the new date.
CREATE TABLE deadline_reminders (
    lesson_id  UUID NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
    student_id UUID NOT NULL,
    stage      VARCHAR(20) NOT NULL,
    due_at     TIMESTAMPTZ NOT NULL,
    sent_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (lesson_id, student_id, stage, due_at)
);
CREATE INDEX idx_deadline_reminders_sent ON deadline_reminders(sent_at);
CREATE INDEX idx_assessment_deadlines_due ON assessment_deadlines(due_at) WHERE due_at IS NOT NULL;
