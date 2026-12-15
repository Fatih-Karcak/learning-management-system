-- Keyset paging of a course's students (deadline reminders, grade export, notice
-- fan-out): "where course_id=? and student_id>? order by student_id" reads this
-- index in order instead of sorting every page of a large course.
CREATE INDEX IF NOT EXISTS idx_enrollments_course_student ON enrollments(course_id, student_id);
