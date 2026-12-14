import { describe, expect, it } from 'vitest';
import { byRecentActivity, nextLessonId } from './learning';
import type { Enrollment } from './types';

const e = (id: string, enrolledAt: string, lastAccessedAt?: string) =>
  ({ id, enrolledAt, lastAccessedAt }) as Enrollment;

describe('byRecentActivity', () => {
  it('puts the most recently studied course first', () => {
    const list = [
      e('old', '2026-01-01', '2026-02-01'),
      e('recent', '2025-01-01', '2026-03-01'),
      e('new-unopened', '2026-02-15'),
    ].sort(byRecentActivity);
    expect(list.map((x) => x.id)).toEqual(['recent', 'new-unopened', 'old']);
  });
});

describe('nextLessonId', () => {
  const ids = ['a', 'b', 'c'];
  it('resumes the lesson in progress', () => {
    expect(
      nextLessonId(ids, [
        { lessonId: 'a', status: 'COMPLETED' },
        { lessonId: 'c', status: 'IN_PROGRESS', lastWatchedAt: '2026-01-02' },
      ]),
    ).toBe('c');
  });
  it('otherwise opens the first unfinished lesson', () => {
    expect(nextLessonId(ids, [{ lessonId: 'a', status: 'COMPLETED' }])).toBe('b');
  });
  it('ignores progress for lessons no longer in the course', () => {
    expect(nextLessonId(ids, [{ lessonId: 'gone', status: 'IN_PROGRESS' }])).toBe('a');
  });
  it('falls back to the first lesson when everything is complete', () => {
    expect(
      nextLessonId(
        ids,
        ids.map((lessonId) => ({ lessonId, status: 'COMPLETED' })),
      ),
    ).toBe('a');
  });
});
