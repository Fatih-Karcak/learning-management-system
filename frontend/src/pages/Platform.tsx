import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { api, body, date, safeUrl, fetchResource } from '../api';
import type { Course, Material } from '../types';
import { useAuth } from '../auth';
import { Empty, ErrorBox, Field, Loading, PageTitle, Submit, Success } from '../ui';
import { WeeklyProgress } from '../WeeklyProgress';
import { t } from '../i18n';
export function CourseAnalytics({ courseId, course }: { courseId: string; course: Course }) {
  const q = useQuery({
    queryKey: ['course-analytics', courseId],
    queryFn: async () => ({
      learning: await api<{
        summary: Record<string, number>;
        lessons: {
          lesson_id: string;
          started: number;
          completed: number;
          average_watched_seconds: number;
        }[];
        weekly: { week: string; enrollments: number }[];
      }>(`/enrollments/courses/${courseId}/analytics`),
      assessments: await api<{
        quizResults: {
          lesson_id: string;
          attempts: number;
          average_score: number;
          passed: number;
        }[];
        assignments: {
          lesson_id: string;
          pending: number;
          accepted: number;
          changes_requested: number;
        }[];
        questions: { lesson_id: string; asked: number; unresolved: number }[];
      }>(`/courses/${courseId}/analytics`),
    }),
  });
  if (q.isPending) return <Loading />;
  if (q.error) return <ErrorBox error={q.error} />;
  const d = q.data!,
    lessons = course.sections?.flatMap((s) => s.lessons) || [];
  return (
    <section className="panel">
      <h2>{t('platform.reportTitle')}</h2>
      <div className="stats-grid">
        {[
          [t('platform.enrolled'), d.learning.summary.enrolled],
          [t('platform.completed'), d.learning.summary.completed],
          [t('platform.inactive'), d.learning.summary.inactive],
          [
            t('platform.avgProgress'),
            t('grades.percent', { n: Math.round(d.learning.summary.average_progress) }),
          ],
        ].map(([label, value]) => (
          <article key={label} className="panel">
            <small>{label}</small>
            <h3>{value}</h3>
          </article>
        ))}
      </div>
      <div className="table-scroll">
        <table>
          <caption>{t('platform.caption')}</caption>
          <thead>
            <tr>
              <th>{t('platform.colLesson')}</th>
              <th>{t('platform.colStarted')}</th>
              <th>{t('platform.completed')}</th>
              <th>{t('platform.colQuizAvg')}</th>
              <th>{t('platform.colPending')}</th>
              <th>{t('platform.colQuestions')}</th>
            </tr>
          </thead>
          <tbody>
            {lessons.map((l) => {
              const progress = d.learning.lessons.find((x) => x.lesson_id === l.id),
                quiz = d.assessments.quizResults.find((x) => x.lesson_id === l.id),
                assignment = d.assessments.assignments.find((x) => x.lesson_id === l.id),
                question = d.assessments.questions.find((x) => x.lesson_id === l.id);
              return (
                <tr key={l.id}>
                  <th>{l.title}</th>
                  <td>{progress?.started || 0}</td>
                  <td>{progress?.completed || 0}</td>
                  <td>{quiz ? t('grades.percent', { n: quiz.average_score }) : '—'}</td>
                  <td>{assignment?.pending || 0}</td>
                  <td>{question?.unresolved || 0}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="muted">{t('platform.reportNote')}</p>
    </section>
  );
}
export function Announcements({
  courseId,
  instructor = false,
}: {
  courseId: string;
  instructor?: boolean;
}) {
  const client = useQueryClient();
  const q = useQuery({
    queryKey: ['announcements', courseId],
    queryFn: ({ signal }) =>
      api<{ id: string; title: string; content: string; created_at: string }[]>(
        `/courses/${courseId}/announcements`,
        { signal },
      ),
  });
  const send = useMutation({
    mutationFn: (data: unknown) =>
      api(`/courses/${courseId}/announcements`, { method: 'POST', body: body(data) }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['announcements', courseId] });
    },
  });
  return (
    <section className="panel">
      <h2>{t('platform.announcements')}</h2>
      {instructor && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            send.mutate({ title: f.get('title'), content: f.get('content') });
          }}
        >
          <Field label={t('platform.annTitle')}>
            <input name="title" required maxLength={200} />
          </Field>
          <Field label={t('platform.annText')}>
            <textarea name="content" required maxLength={10000} rows={4} />
          </Field>
          <Submit busy={send.isPending}>{t('platform.annSubmit')}</Submit>
          {send.isSuccess && <Success>{t('platform.annSaved')}</Success>}
          {send.error && <ErrorBox error={send.error} />}
        </form>
      )}
      {q.isPending ? (
        <Loading />
      ) : q.error ? (
        <ErrorBox error={q.error} />
      ) : q.data?.length ? (
        q.data.map((a) => (
          <article className="notice" key={a.id}>
            <h3>{a.title}</h3>
            <small>{date(a.created_at)}</small>
            <p className="pre-wrap">{a.content}</p>
          </article>
        ))
      ) : (
        <p className="muted">{t('platform.annEmpty')}</p>
      )}
    </section>
  );
}
type Task = { id: string; title: string; due_date: string; enrollment_id?: string; done: boolean };
type StudyData = {
  daily: { day: string; minutes: number }[];
  weekMinutes: number;
  tasks: Task[];
  bookmarks: Bookmark[];
};
type Bookmark = {
  id: string;
  enrollment_id: string;
  lesson_id: string;
  title: string;
  position_seconds: number;
  course_title?: string;
};
export function StudyPlan() {
  const client = useQueryClient();
  const q = useQuery({
    queryKey: ['study-plan'],
    queryFn: ({ signal }) => api<StudyData>('/enrollments/learning/dashboard', { signal }),
  });
  const action = useMutation({
    mutationFn: ({
      path,
      data,
      method = 'POST',
    }: {
      path: string;
      data?: unknown;
      method?: string;
    }) => api(path, { method, body: data === undefined ? undefined : body(data) }),
    onMutate: (input) => {
      const previous = client.getQueryData<StudyData>(['study-plan']);
      if (input.method === 'PUT' && input.path.startsWith('/enrollments/learning/tasks/')) {
        void client.cancelQueries({ queryKey: ['study-plan'] });
        const id = input.path.split('/').at(-1);
        client.setQueryData<StudyData>(['study-plan'], (old) =>
          old
            ? {
                ...old,
                tasks: old.tasks.map((task) =>
                  task.id === id ? { ...task, done: (input.data as { done: boolean }).done } : task,
                ),
              }
            : old,
        );
      }
      return { previous };
    },
    onError: (_error, _input, context) => {
      if (context?.previous) client.setQueryData(['study-plan'], context.previous);
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['study-plan'] });
    },
  });
  return (
    <>
      <PageTitle
        eyebrow={t('platform.studyEyebrow')}
        title={t('platform.studyTitle')}
        description={t('platform.studyDescription')}
      />
      {q.error && <ErrorBox error={q.error} />}{' '}
      {q.isPending ? (
        <Loading />
      ) : (
        <>
          <WeeklyProgress />
          <section className="panel">
            <details>
              <summary>{t('platform.last28')}</summary>
              <table>
                <thead>
                  <tr>
                    <th>{t('platform.colDate')}</th>
                    <th>{t('platform.colMinutes')}</th>
                  </tr>
                </thead>
                <tbody>
                  {q.data?.daily.map((d) => (
                    <tr key={d.day}>
                      <td>{date(d.day)}</td>
                      <td>{Math.round(d.minutes)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          </section>
          <section className="panel">
            <h2>{t('platform.calendar')}</h2>
            <form
              className="form-grid"
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                action.mutate({
                  path: '/enrollments/learning/tasks',
                  data: { title: f.get('title'), dueDate: f.get('dueDate') },
                });
              }}
            >
              <Field label={t('platform.goal')}>
                <input
                  required
                  name="title"
                  maxLength={200}
                  placeholder={t('platform.goalPlaceholder')}
                />
              </Field>
              <Field label={t('platform.goalDate')}>
                <input
                  required
                  type="date"
                  name="dueDate"
                  defaultValue={new Date().toISOString().slice(0, 10)}
                />
              </Field>
              <Submit busy={action.isPending}>{t('platform.addToPlan')}</Submit>
            </form>
            {q.data?.tasks.map((task) => (
              <article className="lesson-row" key={task.id}>
                <TaskCheckbox
                  task={task}
                  pending={action.isPending}
                  toggle={(done) =>
                    action.mutateAsync({
                      path: `/enrollments/learning/tasks/${task.id}`,
                      method: 'PUT',
                      data: { done },
                    })
                  }
                />
                <small>{date(task.due_date)}</small>
                <button
                  className="text-button danger"
                  disabled={action.isPending}
                  onClick={() =>
                    action.mutate({
                      path: `/enrollments/learning/tasks/${task.id}`,
                      method: 'DELETE',
                    })
                  }
                >
                  {t('platform.delete')}
                </button>
              </article>
            ))}
          </section>
          <section className="panel">
            <h2>{t('platform.myBookmarks')}</h2>
            {q.data?.bookmarks.length ? (
              q.data.bookmarks.map((b) => (
                <p key={b.id}>
                  <Link
                    to={`/learn/${b.enrollment_id}?lesson=${b.lesson_id}&time=${b.position_seconds}`}
                  >
                    {b.title} · {b.course_title} ·{' '}
                    {t('platform.seconds', { n: b.position_seconds })}
                  </Link>
                </p>
              ))
            ) : (
              <p>{t('platform.bookmarksEmpty')}</p>
            )}
          </section>
        </>
      )}
      {action.error && <ErrorBox error={action.error} />}
    </>
  );
}
function TaskCheckbox({
  task,
  pending,
  toggle,
}: {
  task: Task;
  pending: boolean;
  toggle: (done: boolean) => Promise<unknown>;
}) {
  const [done, setDone] = useState(task.done);
  useEffect(() => setDone(task.done), [task.done]);
  return (
    <label>
      <input
        type="checkbox"
        checked={done}
        disabled={pending}
        onChange={async (e) => {
          const next = e.currentTarget.checked;
          setDone(next);
          try {
            await toggle(next);
          } catch {
            setDone(!next);
          }
        }}
      />{' '}
      {task.title}
    </label>
  );
}

export function LessonBookmarks({
  enrollmentId,
  lessonId,
  sectionId,
  position,
  onSeek,
}: {
  enrollmentId: string;
  lessonId: string;
  sectionId: string;
  position: number;
  onSeek: (n: number) => void;
}) {
  const client = useQueryClient();
  const path = `/enrollments/${enrollmentId}/bookmarks`;
  const q = useQuery({
    queryKey: ['bookmarks', enrollmentId],
    queryFn: ({ signal }) => api<Bookmark[]>(path, { signal }),
  });
  const add = useMutation({
    mutationFn: (title: string) =>
      api(path, {
        method: 'POST',
        body: body({ lessonId, sectionId, positionSeconds: position, title }),
      }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['bookmarks', enrollmentId] });
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => api(`${path}/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['bookmarks', enrollmentId] });
    },
  });
  return (
    <section className="feature-section">
      <h3>{t('platform.bookmarks')}</h3>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          add.mutate(String(f.get('title')));
        }}
      >
        <Field label={t('platform.bookmarkHere', { n: position })}>
          <input name="title" required maxLength={200} />
        </Field>
        <Submit busy={add.isPending}>{t('platform.addBookmark')}</Submit>
      </form>
      {q.data
        ?.filter((b) => b.lesson_id === lessonId)
        .map((b) => (
          <p key={b.id}>
            <button className="text-button" onClick={() => onSeek(b.position_seconds)}>
              {b.title} · {t('platform.seconds', { n: b.position_seconds })}
            </button>
            <button className="text-button danger" onClick={() => remove.mutate(b.id)}>
              {t('platform.delete')}
            </button>
          </p>
        ))}
      {(q.error || add.error || remove.error) && (
        <ErrorBox error={q.error || add.error || remove.error} />
      )}
    </section>
  );
}
export function LessonMaterials({
  courseId,
  lessonId,
  onMaterials,
}: {
  courseId: string;
  lessonId: string;
  onMaterials?: (m: Material[]) => void;
}) {
  const [error, setError] = useState<unknown>();
  const q = useQuery({
    queryKey: ['materials', courseId, lessonId],
    queryFn: async () => {
      const m = await api<Material[]>(`/courses/${courseId}/lessons/${lessonId}/materials`);
      onMaterials?.(m);
      return m;
    },
  });
  async function download(m: Material) {
    try {
      if (m.url.startsWith('/api/v1/media/resources/')) {
        const blob = await fetchResource(m.url);
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = m.title;
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 10000);
      } else {
        const url = safeUrl(m.url);
        if (url) window.open(url, '_blank', 'noopener,noreferrer');
      }
    } catch (e) {
      setError(e);
    }
  }
  return (
    <section className="feature-section">
      <h3>{t('platform.resources')}</h3>
      {q.error && <ErrorBox error={q.error} />}{' '}
      {q.data
        ?.filter((m) => m.type === 'RESOURCE')
        .map((m, i) => (
          <p key={i}>
            <button className="text-button" onClick={() => void download(m)}>
              {m.title} ↗
            </button>
          </p>
        ))}
      {q.data && !q.data.some((m) => m.type === 'RESOURCE') && (
        <p className="muted">{t('platform.noResources')}</p>
      )}
      {!!error && <ErrorBox error={error} />}
    </section>
  );
}
export function Wishlist() {
  const client = useQueryClient();
  const q = useQuery({
    queryKey: ['wishlist'],
    queryFn: ({ signal }) =>
      api<{ id: string; title: string; instructor_name: string }[]>('/courses/wishlist', {
        signal,
      }),
  });
  const remove = useMutation({
    mutationFn: (id: string) => api(`/courses/${id}/wishlist`, { method: 'DELETE' }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['wishlist'] });
    },
  });
  return (
    <>
      <PageTitle title={t('platform.wishlist')} />
      {q.isPending ? (
        <Loading />
      ) : q.error ? (
        <ErrorBox error={q.error} />
      ) : q.data?.length ? (
        q.data.map((c) => (
          <article className="panel" key={c.id}>
            <h2>
              <Link to={`/courses/${c.id}`}>{c.title}</Link>
            </h2>
            <p>{c.instructor_name}</p>
            <button className="text-button danger" onClick={() => remove.mutate(c.id)}>
              {t('platform.removeFromList')}
            </button>
          </article>
        ))
      ) : (
        <Empty title={t('platform.wishlistEmpty')} text={t('platform.wishlistEmptyText')} />
      )}
      {remove.error && <ErrorBox error={remove.error} />}
    </>
  );
}
export function WishButton({ courseId }: { courseId: string }) {
  const { session } = useAuth();
  const client = useQueryClient();
  const q = useQuery({
    queryKey: ['wishlist'],
    queryFn: ({ signal }) => api<{ id: string }[]>('/courses/wishlist', { signal }),
    enabled: !!session,
  });
  const found = q.data?.some((c) => c.id === courseId);
  const m = useMutation({
    mutationFn: () => api(`/courses/${courseId}/wishlist`, { method: found ? 'DELETE' : 'PUT' }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['wishlist'] });
    },
  });
  return session ? (
    <>
      <button
        className="button secondary"
        aria-pressed={!!found}
        disabled={m.isPending || q.isPending}
        onClick={() => m.mutate()}
      >
        {found ? t('platform.wishRemove') : t('platform.wishAdd')}
      </button>
      {m.error && <ErrorBox error={m.error} />}
    </>
  ) : null;
}
export function RecommendedCourses({ courseId }: { courseId: string }) {
  const q = useQuery({
    queryKey: ['recommended', courseId],
    queryFn: ({ signal }) =>
      api<{ id: string; title: string; instructor_name: string }[]>(
        `/courses/${courseId}/recommendations`,
        { signal },
      ),
  });
  return q.data?.length ? (
    <section className="panel">
      <h2>{t('platform.recommended')}</h2>
      <div className="form-grid">
        {q.data.map((c) => (
          <article key={c.id}>
            <h3>
              <Link to={`/courses/${c.id}`}>{c.title}</Link>
            </h3>
            <p>{c.instructor_name}</p>
          </article>
        ))}
      </div>
    </section>
  ) : null;
}

export function VideoOperations() {
  const client = useQueryClient();
  const q = useQuery({
    queryKey: ['video-operations'],
    queryFn: ({ signal }) =>
      api<{ id: string; original_file_name: string; status: string; failure_reason?: string }[]>(
        '/media/operations',
        { signal },
      ),
    // Poll only while a video is still being processed.
    refetchInterval: (q) =>
      q.state.data?.some((v) => v.status === 'PROCESSING' || v.status === 'QUEUED') ? 15000 : false,
  });
  const retry = useMutation({
    mutationFn: (id: string) => api(`/media/operations/${id}/retry`, { method: 'POST' }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['video-operations'] });
      void client.invalidateQueries({ queryKey: ['media'] });
    },
  });
  return (
    <section className="panel">
      <h2>{t('platform.videoStatus')}</h2>
      {q.error && <ErrorBox error={q.error} />}{' '}
      {q.data?.length ? (
        q.data.map((v) => (
          <article className="notice" key={v.id}>
            <h3>{v.original_file_name}</h3>
            <p>
              {v.status === 'PROCESSING' ? t('platform.processing') : t('platform.processFailed')}
            </p>
            {v.failure_reason && <p>{v.failure_reason}</p>}
            {v.status === 'FAILED' && (
              <button
                className="button secondary"
                disabled={retry.isPending}
                onClick={() => retry.mutate(v.id)}
              >
                {t('platform.reprocess')}
              </button>
            )}
          </article>
        ))
      ) : (
        <p>{t('platform.noVideoJobs')}</p>
      )}
      {retry.error && <ErrorBox error={retry.error} />}
    </section>
  );
}
