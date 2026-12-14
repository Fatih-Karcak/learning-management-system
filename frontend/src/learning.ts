import type { Enrollment } from './types';

/** Most recently studied enrollments first; never-opened ones fall back to their enrollment date. */
export function byRecentActivity(a: Enrollment, b: Enrollment) {
  return (b.lastAccessedAt || b.enrolledAt || '').localeCompare(
    a.lastAccessedAt || a.enrolledAt || '',
  );
}

/** The lesson a student should open next: the one in progress, else the first unfinished one. */
export function nextLessonId(
  lessonIds: string[],
  progress: { lessonId: string; status: string; lastWatchedAt?: string }[],
) {
  const recent = progress
    .filter((p) => p.status === 'IN_PROGRESS' && lessonIds.includes(p.lessonId))
    .sort((a, b) => (b.lastWatchedAt || '').localeCompare(a.lastWatchedAt || ''))[0];
  if (recent) return recent.lessonId;
  const done = new Set(progress.filter((p) => p.status === 'COMPLETED').map((p) => p.lessonId));
  return lessonIds.find((id) => !done.has(id)) ?? lessonIds[0];
}
