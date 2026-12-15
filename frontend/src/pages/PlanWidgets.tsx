import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowRight, CalendarClock } from 'lucide-react';
import { api, dateTime, relativeTime, serverDate } from '../api';
import { t, type MessageKey } from '../i18n';
import type { Deadline, PlanItem, PlanState } from '../types';
import { ErrorBox, Loading } from '../ui';

/*
 * Small, dependency-light pieces of the assessment views that the home dashboard and the lesson
 * outline need. Kept apart from Assessments.tsx so the first page load does not pull in the grade
 * book, grading queue and Markdown renderer.
 */

// ------------------------------------------------------------------ shared

export const planQueryKey = ['assessment-plan'] as const;
export function usePlan(enabled = true) {
  return useQuery({
    queryKey: planQueryKey,
    queryFn: ({ signal }) => api<PlanItem[]>('/courses/assessments/my/plan', { signal }),
    enabled,
    staleTime: 60_000,
  });
}
export function useCourseDeadlines(courseId?: string) {
  return useQuery({
    queryKey: ['deadlines', courseId],
    queryFn: ({ signal }) => api<Deadline[]>(`/courses/${courseId}/deadlines`, { signal }),
    enabled: !!courseId,
    staleTime: 60_000,
  });
}

export const typeKey = (type: string) => `lessonType.${type}` as MessageKey;

/** "Due 16 Dec 2026, 21:00 · in 2 days", in the viewer's language and time zone. */
export function DueText({
  dueAt,
  opensAt,
  originalDueAt,
}: {
  dueAt?: string | null;
  opensAt?: string | null;
  /** The course-wide date, when the viewer has a personal extension. */
  originalDueAt?: string | null;
}) {
  const now = Date.now();
  if (opensAt && serverDate(opensAt).getTime() > now)
    return (
      <span>
        {t('deadline.opens', { date: dateTime(opensAt) })} · {relativeTime(opensAt, now)}
      </span>
    );
  if (!dueAt) return <span>{t('deadline.none')}</span>;
  const past = serverDate(dueAt).getTime() < now;
  return (
    <span>
      {t(past ? 'deadline.closed' : 'deadline.due', { date: dateTime(dueAt) })} ·{' '}
      {relativeTime(dueAt, now)}
      {originalDueAt && (
        <span
          className="badge extension-badge"
          title={t('extension.studentNote', { date: dateTime(originalDueAt) })}
        >
          {t('extension.badge')}
        </span>
      )}
    </span>
  );
}

export function StateBadge({ state }: { state: PlanState }) {
  return <span className={`badge state-${state.toLowerCase()}`}>{t(`plan.state.${state}`)}</span>;
}

export function learnLink(item: {
  enrollmentId?: string | null;
  lessonId: string;
  courseId: string;
}) {
  return item.enrollmentId
    ? `/learn/${item.enrollmentId}?lesson=${item.lessonId}`
    : `/courses/${item.courseId}`;
}

// ------------------------------------------------------------------ student: dashboard widget

/** Overdue work, work sent back for changes and anything due in the next two weeks. */
export function UpcomingWork({ limit = 5, courseId }: { limit?: number; courseId?: string }) {
  const plan = usePlan();
  const horizon = Date.now() + 14 * 86_400_000;
  const items = (plan.data || [])
    .filter((i) => !courseId || i.courseId === courseId)
    .filter(
      (i) =>
        i.state === 'OVERDUE' ||
        i.state === 'CHANGES_REQUESTED' ||
        ((i.state === 'OPEN' || i.state === 'NOT_OPEN') &&
          !!i.dueAt &&
          serverDate(i.dueAt).getTime() <= horizon),
    )
    .sort((a, b) => {
      const rank = (i: PlanItem) =>
        i.state === 'OVERDUE' ? 0 : i.state === 'CHANGES_REQUESTED' ? 1 : 2;
      return (
        rank(a) - rank(b) ||
        (a.dueAt ? serverDate(a.dueAt).getTime() : Infinity) -
          (b.dueAt ? serverDate(b.dueAt).getTime() : Infinity)
      );
    });
  return (
    <section className="panel" aria-labelledby="upcoming-work-title">
      <div className="section-heading compact">
        <h2 id="upcoming-work-title">{t('plan.upcomingTitle')}</h2>
        <Link className="inline-link" to={courseId ? `/grades?course=${courseId}` : '/grades'}>
          {t('plan.seeAll')} <ArrowRight size={16} />
        </Link>
      </div>
      {plan.isPending ? (
        <Loading />
      ) : plan.error ? (
        <ErrorBox error={plan.error} retry={() => void plan.refetch()} />
      ) : items.length ? (
        <ul className="plain-list">
          {items.slice(0, limit).map((i) => (
            <li
              key={i.lessonId}
              className={`task-row work-row ${i.state === 'OVERDUE' ? 'is-overdue' : ''}`}
            >
              {i.state === 'OVERDUE' ? <AlertTriangle size={17} /> : <CalendarClock size={17} />}
              <span>
                <Link to={learnLink(i)}>
                  <b>{i.lessonTitle}</b>
                </Link>
                <small className="table-sub">
                  {!courseId && <>{i.courseTitle} · </>}
                  {t(typeKey(i.type))}
                </small>
              </span>
              <small className={i.state === 'OVERDUE' ? 'overdue' : undefined}>
                {i.state === 'CHANGES_REQUESTED' ? (
                  t('plan.state.CHANGES_REQUESTED')
                ) : (
                  <DueText dueAt={i.dueAt} opensAt={i.opensAt} originalDueAt={i.originalDueAt} />
                )}
              </small>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">{t('plan.upcomingEmpty')}</p>
      )}
    </section>
  );
}
