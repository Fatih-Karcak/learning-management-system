import { useMemo, useState, type FormEvent } from 'react';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import {
  api,
  body,
  dateTime,
  downloadFile,
  fromLocalInput,
  serverDate,
  toLocalInput,
} from '../api';
import { getLocale, t } from '../i18n';
import type { Course, Deadline, DeadlineExtension, Page, RosterRow } from '../types';
import { ErrorBox, Field, Loading, Submit, Success, useDebounced } from '../ui';

const DAY = 24 * 60 * 60 * 1000;

/**
 * Personal deadline extensions of one course: grant one to an enrolled student for one quiz or
 * assignment, see who granted what and why, and remove it again. The server enforces every rule
 * (editors only, enrolled students only, later than the course deadline); the form only helps.
 */
export function ExtensionManager({
  courseId,
  deadlines,
}: {
  courseId: string;
  deadlines: Deadline[];
}) {
  const client = useQueryClient();
  const dated = deadlines.filter((d) => !!d.dueAt);
  const extensions = useQuery({
    queryKey: ['extensions', courseId],
    queryFn: ({ signal }) =>
      api<DeadlineExtension[]>(`/courses/${courseId}/extensions`, { signal }),
  });
  const roster = useInfiniteQuery({
    queryKey: ['roster-picker', courseId],
    queryFn: ({ pageParam, signal }) =>
      api<Page<RosterRow>>(`/enrollments/courses/${courseId}/students?page=${pageParam}&size=100`, {
        signal,
      }),
    initialPageParam: 0,
    getNextPageParam: (last) => (last.last ? undefined : last.number + 1),
    enabled: dated.length > 0,
  });
  const [lessonId, setLessonId] = useState('');
  const [studentId, setStudentId] = useState('');
  const [filter, setFilter] = useState('');
  const [due, setDue] = useState('');
  const [reason, setReason] = useState('');
  const term = useDebounced(filter.trim().toLocaleLowerCase(getLocale()), 150);
  const lesson = dated.find((d) => d.lessonId === lessonId);
  const students = useMemo(() => {
    const rows = (roster.data?.pages ?? [])
      .flatMap((p) => p.content)
      .filter(
        (r) =>
          !!r.enrollment.studentId &&
          (r.enrollment.status === 'ACTIVE' || r.enrollment.status === 'COMPLETED'),
      );
    return term
      ? rows.filter((r) => r.studentName.toLocaleLowerCase(getLocale()).includes(term))
      : rows;
  }, [roster.data, term]);
  const grant = useMutation({
    mutationFn: () =>
      api<DeadlineExtension>(`/courses/${courseId}/lessons/${lessonId}/extensions/${studentId}`, {
        method: 'PUT',
        body: body({ dueAt: fromLocalInput(due), reason: reason.trim() }),
      }),
    onSuccess: () => {
      setReason('');
      void client.invalidateQueries({ queryKey: ['extensions', courseId] });
    },
  });
  const revoke = useMutation({
    mutationFn: (x: DeadlineExtension) =>
      api<void>(`/courses/${courseId}/lessons/${x.lessonId}/extensions/${x.studentId}`, {
        method: 'DELETE',
      }),
    onSuccess: () => void client.invalidateQueries({ queryKey: ['extensions', courseId] }),
  });
  const tooEarly =
    !!lesson?.dueAt && !!due && new Date(due).getTime() <= serverDate(lesson.dueAt).getTime();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (tooEarly || !lessonId || !studentId || !due || !reason.trim()) return;
    grant.mutate();
  };
  const chooseLesson = (id: string) => {
    setLessonId(id);
    const d = dated.find((x) => x.lessonId === id);
    // Start from one day after the course deadline: always a valid extension.
    if (d?.dueAt) setDue(toLocalInput(new Date(serverDate(d.dueAt).getTime() + DAY).toISOString()));
  };

  return (
    <section className="panel" aria-labelledby="extension-manager">
      <h2 id="extension-manager">{t('extension.title')}</h2>
      <p className="muted">{t('extension.help')}</p>
      {!dated.length ? (
        <p className="empty-inline">{t('extension.needsDeadline')}</p>
      ) : (
        <form className="extension-form" onSubmit={submit}>
          <Field label={t('extension.assessment')}>
            <select required value={lessonId} onChange={(e) => chooseLesson(e.target.value)}>
              <option value="">—</option>
              {dated.map((d) => (
                <option key={d.lessonId} value={d.lessonId}>
                  {d.lessonTitle} · {dateTime(d.dueAt!)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t('extension.filterStudents')}>
            <input
              type="search"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              autoComplete="off"
            />
          </Field>
          <Field label={t('extension.student')}>
            <select required value={studentId} onChange={(e) => setStudentId(e.target.value)}>
              <option value="">{t('extension.chooseStudent')}</option>
              {students.map((r) => (
                <option key={r.enrollment.id} value={r.enrollment.studentId}>
                  {r.studentName}
                </option>
              ))}
            </select>
          </Field>
          {roster.isPending && <Loading />}
          {roster.error && <ErrorBox error={roster.error} retry={() => void roster.refetch()} />}
          {roster.data && !roster.data.pages[0]?.totalElements && (
            <p className="empty-inline">{t('extension.noStudents')}</p>
          )}
          {roster.hasNextPage && (
            <button
              type="button"
              className="text-button"
              disabled={roster.isFetchingNextPage}
              onClick={() => void roster.fetchNextPage()}
            >
              {t('extension.moreStudents')}
            </button>
          )}
          <Field label={t('extension.newDue')}>
            <input
              type="datetime-local"
              required
              value={due}
              onChange={(e) => setDue(e.target.value)}
              aria-invalid={tooEarly || undefined}
            />
          </Field>
          <Field label={t('extension.reason')} hint={t('extension.reasonHint')}>
            <textarea
              required
              maxLength={500}
              rows={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </Field>
          {tooEarly && lesson?.dueAt && (
            <p className="error-text" role="alert">
              {t('extension.mustBeLater', { date: dateTime(lesson.dueAt) })}
            </p>
          )}
          <div className="form-actions">
            <Submit busy={grant.isPending}>{t('extension.grant')}</Submit>
          </div>
          {grant.error && <ErrorBox error={grant.error} />}
          {grant.isSuccess && <Success>{t('extension.granted')}</Success>}
        </form>
      )}
      {extensions.isPending ? (
        <Loading />
      ) : extensions.error ? (
        <ErrorBox error={extensions.error} retry={() => void extensions.refetch()} />
      ) : extensions.data?.length ? (
        <div className="table-scroll">
          <table className="stack-table">
            <thead>
              <tr>
                <th>{t('extension.student')}</th>
                <th>{t('extension.assessment')}</th>
                <th>{t('extension.newDue')}</th>
                <th>{t('extension.reason')}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {extensions.data.map((x) => {
                const superseded =
                  !!x.originalDueAt &&
                  serverDate(x.originalDueAt).getTime() >= serverDate(x.dueAt).getTime();
                const name = x.studentName || x.studentId;
                return (
                  <tr key={`${x.lessonId}:${x.studentId}`}>
                    <td data-label={t('extension.student')}>{name}</td>
                    <td data-label={t('extension.assessment')}>{x.lessonTitle}</td>
                    <td data-label={t('extension.newDue')}>
                      <strong>{dateTime(x.dueAt)}</strong>
                      {x.originalDueAt && (
                        <span className="table-sub">
                          {t('extension.original', { date: dateTime(x.originalDueAt) })}
                        </span>
                      )}
                      {superseded && <span className="table-sub">{t('extension.superseded')}</span>}
                    </td>
                    <td data-label={t('extension.reason')}>
                      <span className="pre-wrap">{x.reason}</span>
                      <span className="table-sub">
                        {t('extension.grantedBy', {
                          name: x.grantedByName || '—',
                          date: dateTime(x.grantedAt),
                        })}
                      </span>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="text-button danger"
                        disabled={revoke.isPending}
                        onClick={() => {
                          if (window.confirm(t('extension.revokeConfirm', { name })))
                            revoke.mutate(x);
                        }}
                      >
                        {t('extension.revoke')}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="empty-inline">{t('extension.empty')}</p>
      )}
      {revoke.error && <ErrorBox error={revoke.error} />}
    </section>
  );
}

/**
 * CSV grade export for the instructor's own courses, optionally narrowed to one course and one
 * assessment. The server decides what may be exported; the course list here is only a filter.
 */
export function GradeExport({ courses }: { courses: Pick<Course, 'id' | 'title'>[] }) {
  const [courseId, setCourseId] = useState('');
  const [lessonId, setLessonId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const [done, setDone] = useState(false);
  const deadlines = useQuery({
    queryKey: ['deadlines', courseId],
    queryFn: ({ signal }) => api<Deadline[]>(`/courses/${courseId}/deadlines`, { signal }),
    enabled: !!courseId,
    staleTime: 60_000,
  });
  const run = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    setDone(false);
    const query = new URLSearchParams({ lang: getLocale() });
    if (courseId) query.set('courseId', courseId);
    if (courseId && lessonId) query.set('lessonId', lessonId);
    try {
      await downloadFile(`/courses/assessments/grading/export?${query}`, 'grades.csv');
      setDone(true);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <details className="panel export-panel">
      <summary>
        <Download size={16} aria-hidden /> {t('export.title')}
      </summary>
      <p className="muted">{t('export.help')}</p>
      <form className="toolbar-form" onSubmit={run}>
        <Field label={t('export.course')}>
          <select
            value={courseId}
            onChange={(e) => {
              setCourseId(e.target.value);
              setLessonId('');
            }}
          >
            <option value="">{t('export.allCourses')}</option>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t('export.assessment')}>
          <select
            value={lessonId}
            disabled={!courseId}
            onChange={(e) => setLessonId(e.target.value)}
          >
            <option value="">{t('export.allAssessments')}</option>
            {deadlines.data?.map((d) => (
              <option key={d.lessonId} value={d.lessonId}>
                {d.lessonTitle}
              </option>
            ))}
          </select>
        </Field>
        <button className="button primary" type="submit" disabled={busy}>
          <Download size={16} aria-hidden /> {busy ? t('export.downloading') : t('export.download')}
        </button>
      </form>
      {!!error && <ErrorBox error={error} />}
      {done && <Success>{t('export.done')}</Success>}
    </details>
  );
}
