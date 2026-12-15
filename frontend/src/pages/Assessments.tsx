import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import ReactMarkdown from 'react-markdown';
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  Hourglass,
  ListChecks,
} from 'lucide-react';
import {
  ApiError,
  api,
  body,
  dateTime,
  fromLocalInput,
  number,
  relativeTime,
  safeUrl,
  serverDate,
  toLocalInput,
} from '../api';
import { t, type MessageKey } from '../i18n';
import type {
  AssignmentGrade,
  Deadline,
  GradeBook,
  GradeSummary,
  Page,
  PlanItem,
  PlanState,
  QueueDetail,
  QueueItem,
  QueueSummary,
} from '../types';
import {
  Badge,
  Empty,
  ErrorBox,
  Field,
  Loading,
  Modal,
  PageTitle,
  Pagination,
  Submit,
} from '../ui';
import { ProtectedDownload } from './LearningFeatures';
import { ExtensionManager, GradeExport } from './Extensions';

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

const typeKey = (type: string) => `lessonType.${type}` as MessageKey;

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

function StateBadge({ state }: { state: PlanState }) {
  return <span className={`badge state-${state.toLowerCase()}`}>{t(`plan.state.${state}`)}</span>;
}

function learnLink(item: { enrollmentId?: string | null; lessonId: string; courseId: string }) {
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

// ------------------------------------------------------------------ student: grades page

type PlanFilter = 'PENDING' | 'OVERDUE' | 'SUBMITTED' | 'COMPLETED' | 'ALL';
const planFilters: Record<PlanFilter, (i: PlanItem) => boolean> = {
  PENDING: (i) => ['OPEN', 'NOT_OPEN', 'CHANGES_REQUESTED'].includes(i.state),
  OVERDUE: (i) => i.state === 'OVERDUE',
  SUBMITTED: (i) => i.state === 'SUBMITTED',
  COMPLETED: (i) => i.state === 'COMPLETED',
  ALL: () => true,
};

export function Grades() {
  const [params, setParams] = useSearchParams();
  const view = params.get('view') === 'grades' ? 'grades' : 'work';
  const course = params.get('course') || '';
  const set = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  };
  const plan = usePlan();
  const book = useQuery({
    queryKey: ['grade-book'],
    queryFn: ({ signal }) => api<GradeBook>('/courses/assessments/my/grades', { signal }),
  });
  const courses = useMemo(() => {
    const map = new Map<string, string>();
    plan.data?.forEach((i) => map.set(i.courseId, i.courseTitle));
    book.data?.courses.forEach((c) => c.courseId && map.set(c.courseId, c.courseTitle || ''));
    return [...map.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [plan.data, book.data]);
  return (
    <>
      <PageTitle title={t('grades.title')} description={t('grades.description')} />
      <div className="filter-row" role="group" aria-label={t('grades.filters')}>
        <div className="tab-list" role="tablist" aria-label={t('grades.views')}>
          {(['work', 'grades'] as const).map((key) => (
            <button
              key={key}
              role="tab"
              aria-selected={view === key}
              className={`button ${view === key ? 'primary' : 'secondary'}`}
              onClick={() => set('view', key === 'work' ? '' : key)}
            >
              {key === 'work' ? <ListChecks size={16} /> : <ClipboardCheck size={16} />}{' '}
              {t(key === 'work' ? 'grades.tabWork' : 'grades.tabGrades')}
            </button>
          ))}
        </div>
        <label className="field compact-field">
          <span>{t('grades.course')}</span>
          <select value={course} onChange={(e) => set('course', e.target.value)}>
            <option value="">{t('grades.allCourses')}</option>
            {courses.map(([id, title]) => (
              <option key={id} value={id}>
                {title}
              </option>
            ))}
          </select>
        </label>
      </div>
      {view === 'work' ? (
        <WorkList course={course} />
      ) : book.isPending ? (
        <Loading />
      ) : book.error ? (
        <ErrorBox error={book.error} retry={() => void book.refetch()} />
      ) : (
        <GradeBookView book={book.data} course={course} />
      )}
    </>
  );
}

function WorkList({ course }: { course: string }) {
  const plan = usePlan();
  const [params, setParams] = useSearchParams();
  const filter = (params.get('status') as PlanFilter) || 'PENDING';
  const all = (plan.data || []).filter((i) => !course || i.courseId === course);
  const counts = Object.fromEntries(
    (Object.keys(planFilters) as PlanFilter[]).map((key) => [
      key,
      all.filter(planFilters[key]).length,
    ]),
  ) as Record<PlanFilter, number>;
  const list = all.filter(planFilters[filter] || planFilters.PENDING);
  if (plan.isPending) return <Loading />;
  if (plan.error) return <ErrorBox error={plan.error} retry={() => void plan.refetch()} />;
  if (!all.length) return <Empty title={t('plan.emptyTitle')} text={t('plan.emptyText')} />;
  return (
    <>
      <div className="feature-tabs" role="group" aria-label={t('plan.statusFilter')}>
        {(Object.keys(planFilters) as PlanFilter[]).map((key) => (
          <button
            key={key}
            className={`button ${filter === key ? 'primary' : 'secondary'}`}
            aria-pressed={filter === key}
            onClick={() => {
              const next = new URLSearchParams(params);
              next.set('status', key);
              setParams(next, { replace: true });
            }}
          >
            {t(`plan.filter.${key}`)} <span className="count-pill">{counts[key]}</span>
          </button>
        ))}
      </div>
      {list.length ? (
        <div className="panel table-panel">
          <div className="table-scroll">
            <table className="stack-table">
              <thead>
                <tr>
                  <th>{t('plan.colWork')}</th>
                  <th>{t('plan.colDates')}</th>
                  <th>{t('plan.colStatus')}</th>
                  <th>{t('plan.colResult')}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {list.map((i) => (
                  <tr
                    key={i.lessonId}
                    className={i.state === 'OVERDUE' ? 'row-overdue' : undefined}
                  >
                    <td data-label={t('plan.colWork')}>
                      <strong>{i.lessonTitle}</strong>
                      <span className="table-sub">
                        {i.courseTitle} · {t(typeKey(i.type))}
                      </span>
                    </td>
                    <td data-label={t('plan.colDates')}>
                      <DueText
                        dueAt={i.dueAt}
                        opensAt={i.opensAt}
                        originalDueAt={i.originalDueAt}
                      />
                      {i.submittedAt && (
                        <span className="table-sub">
                          {t('plan.submittedAt', { date: dateTime(i.submittedAt) })}
                          {i.late && <> · {t('plan.late')}</>}
                        </span>
                      )}
                    </td>
                    <td data-label={t('plan.colStatus')}>
                      <StateBadge state={i.state} />
                    </td>
                    <td data-label={t('plan.colResult')}>
                      {i.score == null
                        ? i.state === 'SUBMITTED'
                          ? t('grades.awaiting')
                          : '—'
                        : i.type === 'QUIZ'
                          ? t('grades.percent', { n: number(i.score) })
                          : t('grades.points', { n: number(i.score) })}
                    </td>
                    <td>
                      <Link className="button secondary small" to={learnLink(i)}>
                        {t(
                          i.state === 'COMPLETED' || i.state === 'SUBMITTED'
                            ? 'plan.open'
                            : 'plan.start',
                        )}
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <p className="empty-inline">{t(`plan.filterEmpty.${filter}`)}</p>
      )}
    </>
  );
}

function SummaryCards({ summary }: { summary: GradeSummary }) {
  const cards: [string, string, string][] = [
    [
      t('grades.quizAverage'),
      summary.quizAverage == null ? '—' : t('grades.percent', { n: number(summary.quizAverage) }),
      t('grades.quizzesPassed', { passed: summary.quizzesPassed, taken: summary.quizzesTaken }),
    ],
    [
      t('grades.assignmentAverage'),
      summary.assignmentAverage == null
        ? '—'
        : t('grades.points', { n: number(summary.assignmentAverage) }),
      t('grades.assignmentsAccepted', {
        accepted: summary.assignmentsAccepted,
        total: summary.assignmentsSubmitted,
      }),
    ],
    [
      t('grades.awaitingTitle'),
      String(summary.assignmentsAwaiting),
      summary.assignmentsChangesRequested
        ? t('grades.changesRequestedCount', { n: summary.assignmentsChangesRequested })
        : t('grades.awaitingHint'),
    ],
  ];
  return (
    <div className="stats-grid three">
      {cards.map(([label, value, hint]) => (
        <div className="stat-card plain" key={label}>
          <div>
            <strong>{value}</strong>
            <p>{label}</p>
            <small className="table-sub">{hint}</small>
          </div>
        </div>
      ))}
    </div>
  );
}

function assignmentResult(a: AssignmentGrade) {
  if (a.status === 'SUBMITTED') return t('grades.awaiting');
  if (a.score == null)
    return t(a.status === 'ACCEPTED' ? 'grades.acceptedNoScore' : 'grades.noScore');
  return t('grades.points', { n: number(a.score) });
}

function GradeBookView({ book, course }: { book: GradeBook; course: string }) {
  const [type, setType] = useState<'ALL' | 'QUIZ' | 'ASSIGNMENT'>('ALL');
  const quizzes = book.quizzes.filter((q) => !course || q.courseId === course);
  const assignments = book.assignments.filter((a) => !course || a.courseId === course);
  const summary = course ? book.courses.find((c) => c.courseId === course) : book.overall;
  if (!book.quizzes.length && !book.assignments.length)
    return <Empty title={t('grades.emptyTitle')} text={t('grades.emptyText')} />;
  return (
    <>
      {summary && <SummaryCards summary={summary} />}
      {!course && book.courses.length > 1 && (
        <section className="panel">
          <h2>{t('grades.byCourse')}</h2>
          <div className="table-scroll">
            <table className="stack-table">
              <thead>
                <tr>
                  <th>{t('grades.course')}</th>
                  <th>{t('grades.quizAverage')}</th>
                  <th>{t('grades.assignmentAverage')}</th>
                  <th>{t('grades.awaitingTitle')}</th>
                </tr>
              </thead>
              <tbody>
                {book.courses.map((c) => (
                  <tr key={c.courseId}>
                    <td data-label={t('grades.course')}>
                      <strong>{c.courseTitle}</strong>
                    </td>
                    <td data-label={t('grades.quizAverage')}>
                      {c.quizAverage == null
                        ? '—'
                        : t('grades.percent', { n: number(c.quizAverage) })}
                    </td>
                    <td data-label={t('grades.assignmentAverage')}>
                      {c.assignmentAverage == null
                        ? '—'
                        : t('grades.points', { n: number(c.assignmentAverage) })}
                    </td>
                    <td data-label={t('grades.awaitingTitle')}>{c.assignmentsAwaiting}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      <div className="feature-tabs" role="group" aria-label={t('grades.typeFilter')}>
        {(['ALL', 'QUIZ', 'ASSIGNMENT'] as const).map((key) => (
          <button
            key={key}
            className={`button ${type === key ? 'primary' : 'secondary'}`}
            aria-pressed={type === key}
            onClick={() => setType(key)}
          >
            {key === 'ALL' ? t('grades.allTypes') : t(typeKey(key))}
          </button>
        ))}
      </div>
      {type !== 'ASSIGNMENT' && (
        <section className="panel table-panel" aria-labelledby="quiz-grades">
          <h2 id="quiz-grades" className="table-title">
            {t('grades.quizzes')}
          </h2>
          {quizzes.length ? (
            <div className="table-scroll">
              <table className="stack-table">
                <thead>
                  <tr>
                    <th>{t('plan.colWork')}</th>
                    <th>{t('grades.best')}</th>
                    <th>{t('grades.last')}</th>
                    <th>{t('grades.attempts')}</th>
                    <th>{t('plan.colStatus')}</th>
                  </tr>
                </thead>
                <tbody>
                  {quizzes.map((q) => (
                    <tr key={q.lessonId}>
                      <td data-label={t('plan.colWork')}>
                        <Link to={learnLink(q)}>
                          <strong>{q.lessonTitle}</strong>
                        </Link>
                        <span className="table-sub">{q.courseTitle}</span>
                      </td>
                      <td data-label={t('grades.best')}>
                        {t('grades.percent', { n: number(q.bestScore) })}
                      </td>
                      <td data-label={t('grades.last')}>
                        {t('grades.percent', { n: number(q.lastScore) })}
                        {q.lastAttemptAt && (
                          <span className="table-sub">{dateTime(q.lastAttemptAt)}</span>
                        )}
                      </td>
                      <td data-label={t('grades.attempts')}>{q.attempts}</td>
                      <td data-label={t('plan.colStatus')}>
                        <span className={`badge ${q.passed ? 'green' : ''}`}>
                          {q.passed ? t('grades.passed') : t('grades.notPassedYet')}
                        </span>
                        {q.passingScore != null && (
                          <span className="table-sub">
                            {t('grades.passingScore', { n: q.passingScore })}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="empty-inline">{t('grades.noQuizzes')}</p>
          )}
        </section>
      )}
      {type !== 'QUIZ' && (
        <section className="panel table-panel" aria-labelledby="assignment-grades">
          <h2 id="assignment-grades" className="table-title">
            {t('grades.assignments')}
          </h2>
          {assignments.length ? (
            <div className="table-scroll">
              <table className="stack-table">
                <thead>
                  <tr>
                    <th>{t('plan.colWork')}</th>
                    <th>{t('grades.result')}</th>
                    <th>{t('plan.colStatus')}</th>
                    <th>{t('grades.feedback')}</th>
                  </tr>
                </thead>
                <tbody>
                  {assignments.map((a) => (
                    <tr key={a.lessonId}>
                      <td data-label={t('plan.colWork')}>
                        <Link to={learnLink(a)}>
                          <strong>{a.lessonTitle}</strong>
                        </Link>
                        <span className="table-sub">
                          {a.courseTitle} ·{' '}
                          {t('plan.submittedAt', { date: dateTime(a.submittedAt) })}
                          {a.late && <> · {t('plan.late')}</>}
                        </span>
                      </td>
                      <td data-label={t('grades.result')}>{assignmentResult(a)}</td>
                      <td data-label={t('plan.colStatus')}>
                        <Badge value={a.status} />
                        {a.gradedAt && <span className="table-sub">{dateTime(a.gradedAt)}</span>}
                      </td>
                      <td data-label={t('grades.feedback')} className="feedback-cell">
                        {a.feedback || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="empty-inline">{t('grades.noAssignments')}</p>
          )}
        </section>
      )}
    </>
  );
}

// ------------------------------------------------------------------ lesson page notice

/** The open/due window of one quiz or assignment, shown above it in the lesson player. */
export function AssessmentWindow({
  courseId,
  lessonId,
  type,
}: {
  courseId: string;
  lessonId: string;
  type: 'QUIZ' | 'ASSIGNMENT';
}) {
  const deadlines = useCourseDeadlines(courseId);
  const d = deadlines.data?.find((x) => x.lessonId === lessonId);
  if (!d || (!d.dueAt && !d.opensAt)) return null;
  const now = Date.now();
  const notOpen = !!d.opensAt && serverDate(d.opensAt).getTime() > now;
  const closed = !!d.dueAt && serverDate(d.dueAt).getTime() < now;
  const tone = closed ? (type === 'QUIZ' ? 'error' : 'warning') : notOpen ? 'warning' : '';
  return (
    <div className={`notice ${tone}`} role="note">
      <CalendarClock size={18} />
      <div>
        <strong>
          <DueText dueAt={d.dueAt} opensAt={d.opensAt} originalDueAt={d.originalDueAt} />
        </strong>
        {d.originalDueAt && (
          <p className="muted">{t('extension.studentNote', { date: dateTime(d.originalDueAt) })}</p>
        )}
        <p>
          {notOpen
            ? t(type === 'QUIZ' ? 'deadline.quizNotOpen' : 'deadline.assignmentNotOpen')
            : closed
              ? t(type === 'QUIZ' ? 'deadline.quizClosed' : 'deadline.assignmentLate')
              : t(type === 'QUIZ' ? 'deadline.quizOpen' : 'deadline.assignmentOpen')}
        </p>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ instructor: deadline manager

export function DeadlineManager({ courseId }: { courseId: string }) {
  const deadlines = useCourseDeadlines(courseId);
  if (deadlines.isPending) return <Loading />;
  if (deadlines.error)
    return <ErrorBox error={deadlines.error} retry={() => void deadlines.refetch()} />;
  return (
    <section className="panel" aria-labelledby="deadline-manager">
      <h2 id="deadline-manager">{t('deadline.managerTitle')}</h2>
      <p className="muted">{t('deadline.managerHelp')}</p>
      <ul className="small-note-list">
        <li>{t('deadline.ruleQuiz')}</li>
        <li>{t('deadline.ruleAssignment')}</li>
        <li>
          {t('deadline.ruleTimezone', { zone: Intl.DateTimeFormat().resolvedOptions().timeZone })}
        </li>
      </ul>
      {deadlines.data?.length ? (
        deadlines.data.map((d) => <DeadlineRow key={d.lessonId} courseId={courseId} deadline={d} />)
      ) : (
        <p className="empty-inline">{t('deadline.noAssessments')}</p>
      )}
    </section>
  );
}

/** Deadlines plus personal extensions: what the instructor's "dates" tab shows. */
export function DeadlinesAndExtensions({ courseId }: { courseId: string }) {
  const deadlines = useCourseDeadlines(courseId);
  return (
    <>
      <DeadlineManager courseId={courseId} />
      {deadlines.data && <ExtensionManager courseId={courseId} deadlines={deadlines.data} />}
    </>
  );
}

function DeadlineRow({ courseId, deadline }: { courseId: string; deadline: Deadline }) {
  const client = useQueryClient();
  const [opens, setOpens] = useState(toLocalInput(deadline.opensAt));
  const [due, setDue] = useState(toLocalInput(deadline.dueAt));
  useEffect(() => {
    setOpens(toLocalInput(deadline.opensAt));
    setDue(toLocalInput(deadline.dueAt));
  }, [deadline.opensAt, deadline.dueAt]);
  const save = useMutation({
    mutationFn: (input: { opensAt: string | null; dueAt: string | null }) =>
      api<Deadline>(`/courses/${courseId}/lessons/${deadline.lessonId}/deadline`, {
        method: 'PUT',
        body: body(input),
      }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['deadlines', courseId] });
      void client.invalidateQueries({ queryKey: planQueryKey });
    },
  });
  const orderError = !!opens && !!due && new Date(opens) >= new Date(due);
  const dirty = opens !== toLocalInput(deadline.opensAt) || due !== toLocalInput(deadline.dueAt);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (orderError) return;
    save.mutate({ opensAt: fromLocalInput(opens), dueAt: fromLocalInput(due) });
  };
  const id = deadline.lessonId;
  return (
    <form className="deadline-row" onSubmit={submit} aria-label={deadline.lessonTitle}>
      <div className="deadline-title">
        <strong>{deadline.lessonTitle}</strong>
        <span className="table-sub">
          {deadline.sectionTitle} · {t(typeKey(deadline.type))}
        </span>
      </div>
      <label className="field" htmlFor={`opens-${id}`}>
        <span>{t('deadline.opensLabel')}</span>
        <input
          id={`opens-${id}`}
          type="datetime-local"
          value={opens}
          onChange={(e) => setOpens(e.target.value)}
        />
      </label>
      <label className="field" htmlFor={`due-${id}`}>
        <span>{t('deadline.dueLabel')}</span>
        <input
          id={`due-${id}`}
          type="datetime-local"
          value={due}
          onChange={(e) => setDue(e.target.value)}
          aria-invalid={orderError || undefined}
        />
      </label>
      <div className="form-actions">
        <Submit busy={save.isPending}>{t('common.save')}</Submit>
        {(opens || due) && (
          <button
            type="button"
            className="text-button"
            onClick={() => {
              setOpens('');
              setDue('');
              save.mutate({ opensAt: null, dueAt: null });
            }}
          >
            {t('deadline.clear')}
          </button>
        )}
      </div>
      {orderError && <p className="error-text">{t('deadline.orderError')}</p>}
      {save.error && <ErrorBox error={save.error} />}
      {save.isSuccess && !dirty && (
        <p className="success-text" role="status">
          {t('deadline.saved')}
        </p>
      )}
    </form>
  );
}

// ------------------------------------------------------------------ instructor: grading queue

const queueStatuses = ['SUBMITTED', 'CHANGES_REQUESTED', 'ACCEPTED', 'ALL'] as const;

export function GradingQueue() {
  const [params, setParams] = useSearchParams();
  const status = (params.get('status') as (typeof queueStatuses)[number]) || 'SUBMITTED';
  const course = params.get('course') || '';
  const sort = params.get('sort') === 'newest' ? 'newest' : 'oldest';
  const page = Number(params.get('page') || 0);
  const open = params.get('submission');
  const set = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    setParams(next, { replace: true });
  };
  const summary = useQuery({
    queryKey: ['grading-summary'],
    queryFn: ({ signal }) => api<QueueSummary>('/courses/assessments/grading/summary', { signal }),
  });
  const queue = useQuery({
    queryKey: ['grading-queue', status, course, sort, page],
    queryFn: ({ signal }) =>
      api<Page<QueueItem>>(
        `/courses/assessments/grading?status=${status}&sort=${sort}&page=${page}&size=20${course ? `&courseId=${course}` : ''}`,
        { signal },
      ),
    placeholderData: (previous) => previous,
  });
  const counts: Record<string, number | undefined> = {
    SUBMITTED: summary.data?.waiting,
    CHANGES_REQUESTED: summary.data?.changesRequested,
    ACCEPTED: summary.data?.accepted,
  };
  return (
    <>
      <PageTitle title={t('grading.title')} description={t('grading.description')} />
      <div className="feature-tabs" role="group" aria-label={t('grading.statusFilter')}>
        {queueStatuses.map((key) => (
          <button
            key={key}
            className={`button ${status === key ? 'primary' : 'secondary'}`}
            aria-pressed={status === key}
            onClick={() => set({ status: key === 'SUBMITTED' ? null : key, page: null })}
          >
            {t(`grading.filter.${key}`)}
            {counts[key] != null && <span className="count-pill">{counts[key]}</span>}
          </button>
        ))}
      </div>
      <div className="filter-row">
        <label className="field compact-field">
          <span>{t('grades.course')}</span>
          <select value={course} onChange={(e) => set({ course: e.target.value, page: null })}>
            <option value="">{t('grades.allCourses')}</option>
            {summary.data?.courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
                {c.waiting ? ` (${c.waiting})` : ''}
              </option>
            ))}
          </select>
        </label>
        <label className="field compact-field">
          <span>{t('grading.sort')}</span>
          <select
            value={sort}
            onChange={(e) =>
              set({ sort: e.target.value === 'newest' ? 'newest' : null, page: null })
            }
          >
            <option value="oldest">{t('grading.sortOldest')}</option>
            <option value="newest">{t('grading.sortNewest')}</option>
          </select>
        </label>
      </div>
      {summary.error && <ErrorBox error={summary.error} retry={() => void summary.refetch()} />}
      {summary.data && <GradeExport courses={summary.data.courses} />}
      {queue.isPending ? (
        <Loading />
      ) : queue.error ? (
        <ErrorBox error={queue.error} retry={() => void queue.refetch()} />
      ) : queue.data.content.length ? (
        <>
          <div className="panel table-panel">
            <div className="table-scroll">
              <table className="stack-table">
                <thead>
                  <tr>
                    <th>{t('grading.colStudent')}</th>
                    <th>{t('plan.colWork')}</th>
                    <th>{t('grading.colSubmitted')}</th>
                    <th>{t('plan.colStatus')}</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {queue.data.content.map((item) => (
                    <tr key={item.id}>
                      <td data-label={t('grading.colStudent')}>
                        <strong>{item.studentName}</strong>
                      </td>
                      <td data-label={t('plan.colWork')}>
                        <strong>{item.lessonTitle}</strong>
                        <span className="table-sub">{item.courseTitle}</span>
                      </td>
                      <td data-label={t('grading.colSubmitted')}>
                        {dateTime(item.submittedAt)}
                        <span className="table-sub">
                          {item.status === 'SUBMITTED'
                            ? t('grading.waitingFor', { time: relativeTime(item.submittedAt) })
                            : item.gradedAt
                              ? t('grading.gradedAt', { date: dateTime(item.gradedAt) })
                              : ''}
                        </span>
                        {item.late && <span className="badge state-overdue">{t('plan.late')}</span>}
                      </td>
                      <td data-label={t('plan.colStatus')}>
                        <Badge value={item.status} />
                        {item.score != null && (
                          <span className="table-sub">{t('grades.points', { n: item.score })}</span>
                        )}
                      </td>
                      <td>
                        <button
                          className="button secondary small"
                          onClick={() => set({ submission: item.id })}
                          aria-label={t('grading.openFor', {
                            name: item.studentName,
                            work: item.lessonTitle,
                          })}
                        >
                          {t(item.status === 'SUBMITTED' ? 'grading.grade' : 'grading.review')}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <Pagination
            page={page}
            pages={queue.data.totalPages}
            onChange={(n) => set({ page: n ? String(n) : null })}
          />
        </>
      ) : (
        <Empty
          title={t(status === 'SUBMITTED' ? 'grading.emptyTitle' : 'grading.emptyFilteredTitle')}
          text={t(status === 'SUBMITTED' ? 'grading.emptyText' : 'grading.emptyFilteredText')}
        />
      )}
      {open && <GradingModal id={open} onClose={() => set({ submission: null })} />}
    </>
  );
}

function GradingModal({ id, onClose }: { id: string; onClose: () => void }) {
  const client = useQueryClient();
  const detail = useQuery({
    queryKey: ['grading-detail', id],
    queryFn: ({ signal }) => api<QueueDetail>(`/courses/assessments/grading/${id}`, { signal }),
  });
  const grade = useMutation({
    mutationFn: (input: {
      courseId: string;
      lessonId: string;
      status: string;
      score: number | null;
      feedback: string;
      revision: number;
    }) =>
      api(`/courses/${input.courseId}/lessons/${input.lessonId}/assignment/submissions/${id}`, {
        method: 'PUT',
        body: body({
          status: input.status,
          score: input.score,
          feedback: input.feedback,
          revision: input.revision,
        }),
      }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['grading-queue'] });
      void client.invalidateQueries({ queryKey: ['grading-summary'] });
      void client.invalidateQueries({ queryKey: ['grading-detail', id] });
      void client.invalidateQueries({ queryKey: ['assignment-grading'] });
    },
    onError: (error) => {
      // Someone (or the student) changed it meanwhile: show the current version.
      if (error instanceof ApiError && error.status === 409)
        void client.invalidateQueries({ queryKey: ['grading-detail', id] });
    },
  });
  const d = detail.data;
  return (
    <Modal
      title={d ? `${d.item.studentName} · ${d.item.lessonTitle}` : t('grading.title')}
      onClose={onClose}
    >
      {detail.isPending ? (
        <Loading />
      ) : detail.error ? (
        <ErrorBox error={detail.error} retry={() => void detail.refetch()} />
      ) : (
        d && (
          <div className="grading-detail">
            <p className="muted">
              {d.item.courseTitle} · {t('plan.submittedAt', { date: dateTime(d.item.submittedAt) })}
              {d.item.dueAt && <> · {t('deadline.due', { date: dateTime(d.item.dueAt) })}</>}
              {d.item.originalDueAt && (
                <> · {t('extension.original', { date: dateTime(d.item.originalDueAt) })}</>
              )}
            </p>
            {d.item.late && (
              <div className="notice warning" role="note">
                <Hourglass size={18} />
                <p>{t('grading.lateNotice')}</p>
              </div>
            )}
            <div className="prose submission-body">
              <ReactMarkdown>{d.content}</ReactMarkdown>
            </div>
            {d.attachmentUrl?.startsWith('/api/v1/media/resources/') ? (
              <ProtectedDownload url={d.attachmentUrl} />
            ) : (
              safeUrl(d.attachmentUrl) && (
                <a href={safeUrl(d.attachmentUrl)} target="_blank" rel="noreferrer noopener">
                  <FileText size={16} /> {t('grading.openLink')}
                </a>
              )
            )}
            {!!d.history.length && (
              <details>
                <summary>{t('grading.history', { n: d.history.length })}</summary>
                {d.history.map((h) => (
                  <article className="notice" key={h.id}>
                    <div>
                      <strong>
                        {dateTime(h.created_at)} · {t(`status.${h.status}` as MessageKey)}
                        {h.score != null && <> · {t('grades.points', { n: h.score })}</>}
                      </strong>
                      <p className="pre-wrap">{h.content}</p>
                      {h.feedback && <p>{t('grading.previousFeedback', { text: h.feedback })}</p>}
                    </div>
                  </article>
                ))}
              </details>
            )}
            <form
              key={d.item.revision}
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                grade.mutate({
                  courseId: d.item.courseId,
                  lessonId: d.item.lessonId,
                  status: String(f.get('status')),
                  score: f.get('score') ? Number(f.get('score')) : null,
                  feedback: String(f.get('feedback') || ''),
                  revision: d.item.revision,
                });
              }}
            >
              <Field label={t('grading.decision')}>
                <select
                  name="status"
                  defaultValue={
                    d.item.status === 'CHANGES_REQUESTED' ? 'CHANGES_REQUESTED' : 'ACCEPTED'
                  }
                >
                  <option value="ACCEPTED">{t('grading.accept')}</option>
                  <option value="CHANGES_REQUESTED" disabled={d.item.status === 'ACCEPTED'}>
                    {t('grading.requestChanges')}
                  </option>
                </select>
              </Field>
              <Field label={t('grading.score')}>
                <input
                  name="score"
                  type="number"
                  min={0}
                  max={100}
                  defaultValue={d.item.score ?? ''}
                />
              </Field>
              <Field label={t('grading.feedback')}>
                <textarea
                  name="feedback"
                  rows={5}
                  maxLength={10000}
                  defaultValue={d.feedback ?? ''}
                />
              </Field>
              <p className="small-note">{t('grading.scoreHelp')}</p>
              {grade.error && <ErrorBox error={grade.error} />}
              {grade.isSuccess && (
                <p className="success-text" role="status">
                  <CheckCircle2 size={16} /> {t('grading.saved')}
                </p>
              )}
              <div className="form-actions">
                <Submit busy={grade.isPending}>{t('grading.save')}</Submit>
                <button type="button" className="button secondary" onClick={onClose}>
                  {t('common.close')}
                </button>
              </div>
            </form>
          </div>
        )
      )}
    </Modal>
  );
}
