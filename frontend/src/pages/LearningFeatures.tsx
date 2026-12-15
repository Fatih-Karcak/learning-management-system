import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import ReactMarkdown from 'react-markdown';
import { api, body, date, dateTime, number, safeUrl, fetchResource } from '../api';
import { t } from '../i18n';
import { useAuth } from '../auth';
import type {
  AssignmentSubmission,
  CourseQuestion,
  QuestionReply,
  Quiz,
  QuizAttempt,
  LessonNote,
  Page,
  RosterRow,
} from '../types';
import {
  Badge,
  Empty,
  ErrorBox,
  Field,
  Loading,
  Pagination,
  Submit,
  Success,
  useDraft,
} from '../ui';

/** "4 min 30 s" style duration in the current language. */
function formatDuration(seconds: number) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return m ? (s ? t('quiz.minSec', { m, s }) : t('quiz.min', { m })) : t('quiz.sec', { s });
}

export function QuizLesson({
  courseId,
  lessonId,
  enrollmentId,
  onCompleted,
}: {
  courseId: string;
  lessonId: string;
  enrollmentId: string;
  onCompleted: () => void;
}) {
  const path = `/courses/${courseId}/lessons/${lessonId}/quiz`;
  const client = useQueryClient();
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [active, setActive] = useState<{ id: string; expiresAt: string; quiz: Quiz }>();
  const [now, setNow] = useState(Date.now());
  const quiz = useQuery({
    queryKey: ['quiz', lessonId],
    queryFn: ({ signal }) => api<Quiz>(path, { signal }),
  });
  const attempts = useQuery({
    queryKey: ['quiz-attempts', lessonId],
    queryFn: ({ signal }) => api<QuizAttempt[]>(`${path}/attempts`, { signal }),
  });
  const start = useMutation({
    mutationFn: () =>
      api<{ id: string; expiresAt: string; quiz: Quiz }>(`${path}/start`, {
        method: 'POST',
        body: body({ enrollmentId }),
      }),
    onSuccess: (value) => {
      setActive(value);
      setAnswers({});
      setNow(Date.now());
      submit.reset();
    },
  });
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [active]);
  const actual = active?.quiz || quiz.data;
  const managed = !!(
    quiz.data?.maxAttempts ||
    quiz.data?.timeLimitSeconds ||
    quiz.data?.questionCount ||
    quiz.data?.randomize
  );
  const remaining = active
    ? Math.max(0, Math.floor((new Date(active.expiresAt).getTime() - now) / 1000))
    : undefined;
  const expired = remaining === 0;
  const submit = useMutation({
    mutationFn: () =>
      api<QuizAttempt>(`${path}/attempts`, {
        method: 'POST',
        body: body({
          enrollmentId,
          sessionId: active?.id,
          answers: actual!.questions.map((q) => ({ questionId: q.id, option: answers[q.id] })),
        }),
      }),
    onSuccess: (result) => {
      void client.invalidateQueries({ queryKey: ['quiz-attempts', lessonId] });
      void client.invalidateQueries({ queryKey: ['assessment-plan'] });
      void client.invalidateQueries({ queryKey: ['grade-book'] });
      if (result.passed) onCompleted();
    },
  });
  if (quiz.isPending) return <Loading />;
  if (quiz.error) return <ErrorBox error={quiz.error} retry={() => void quiz.refetch()} />;
  return (
    <section className="feature-section">
      <h3>{t('quiz.title')}</h3>
      <p>
        {t('quiz.passing', { n: actual!.passingScore })}
        {quiz.data?.maxAttempts ? ` ${t('quiz.maxAttempts', { n: quiz.data.maxAttempts })}` : ''}
        {quiz.data?.timeLimitSeconds
          ? ` ${t('quiz.timeLimit', { n: formatDuration(quiz.data.timeLimitSeconds) })}`
          : ''}
      </p>
      {managed && !active ? (
        <button
          className="button primary"
          disabled={start.isPending}
          onClick={() => start.mutate()}
        >
          {t('quiz.start')}
        </button>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit.mutate();
          }}
        >
          {active && quiz.data?.timeLimitSeconds && (
            <p role="timer">{t('quiz.remaining', { time: formatDuration(remaining ?? 0) })}</p>
          )}
          <fieldset
            disabled={expired || submit.isSuccess || submit.isPending}
            className="workspace-fields"
          >
            {actual!.questions.map((q, i) => (
              <fieldset className="quiz-question" key={q.id}>
                <legend>
                  {i + 1}. {q.prompt}
                </legend>
                {q.options.map((option, index) => (
                  <label className="checkbox-field" key={index}>
                    <input
                      type="radio"
                      name={q.id}
                      required
                      checked={answers[q.id] === index}
                      onChange={() => setAnswers({ ...answers, [q.id]: index })}
                    />
                    {option}
                  </label>
                ))}
              </fieldset>
            ))}
            <Submit busy={submit.isPending}>{t('quiz.submit')}</Submit>
          </fieldset>
          {submit.error && <ErrorBox error={submit.error} />}{' '}
          {submit.data && (
            <div className={`notice ${submit.data.passed ? 'success' : 'warning'}`} role="status">
              {t('quiz.score', { n: number(submit.data.score) })}{' '}
              {submit.data.passed ? t('quiz.passed') : t('quiz.notPassed')}
              <ul>
                {submit.data.feedback?.map((f) => (
                  <li key={f.questionId}>
                    {actual!.questions.find((q) => q.id === f.questionId)?.prompt}:{' '}
                    {f.correct ? t('quiz.correct') : t('quiz.studyAgain')}
                    {f.explanation ? ` — ${f.explanation}` : ''}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {(submit.isSuccess || expired) && (
            <>
              <p>{expired ? t('quiz.expired') : ''}</p>
              <button
                type="button"
                className="button secondary"
                disabled={start.isPending}
                onClick={() => (managed ? start.mutate() : (submit.reset(), setAnswers({})))}
              >
                {t('quiz.retry')}
              </button>
            </>
          )}
        </form>
      )}
      {start.error && <ErrorBox error={start.error} />}{' '}
      {attempts.error && <ErrorBox error={attempts.error} />}{' '}
      {!!attempts.data?.length && (
        <details>
          <summary>{t('quiz.previous', { n: attempts.data.length })}</summary>
          <ul>
            {attempts.data.map((a) => (
              <li key={a.id}>
                {t('grades.percent', { n: number(a.score) })} ·{' '}
                {a.passed ? t('grades.passed') : t('grades.notPassedYet')}
                {a.created_at ? ` · ${dateTime(a.created_at)}` : ''}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

export function AssignmentLesson({
  courseId,
  lessonId,
  enrollmentId,
  onCompleted,
}: {
  courseId: string;
  lessonId: string;
  enrollmentId: string;
  onCompleted: () => void;
}) {
  const path = `/courses/${courseId}/lessons/${lessonId}/assignment`;
  const [attachment, setAttachment] = useState<string>();
  const [uploadError, setUploadError] = useState<unknown>();
  const [uploading, setUploading] = useState(false);
  const client = useQueryClient();
  const draft = useDraft(`assignment.${lessonId}`);
  const history = useQuery({
    queryKey: ['assignment-history', lessonId],
    queryFn: ({ signal }) =>
      api<{ id: string; content: string; status: string; feedback?: string; created_at: string }[]>(
        `${path}/history`,
        { signal },
      ),
  });
  const submission = useQuery({
    queryKey: ['assignment', lessonId],
    queryFn: ({ signal }) => api<AssignmentSubmission | null>(`${path}/my`, { signal }),
    refetchInterval: (q) => (q.state.data?.status === 'SUBMITTED' ? 15000 : false),
  });
  const send = useMutation({
    mutationFn: (data: unknown) =>
      api<AssignmentSubmission>(path, { method: 'POST', body: body(data) }),
    onSuccess: () => {
      draft.clear();
      void client.invalidateQueries({ queryKey: ['assignment', lessonId] });
      void client.invalidateQueries({ queryKey: ['assignment-history', lessonId] });
      void client.invalidateQueries({ queryKey: ['assessment-plan'] });
      void client.invalidateQueries({ queryKey: ['grade-book'] });
      onCompleted();
    },
  });
  if (submission.isPending) return <Loading />;
  if (submission.error)
    return <ErrorBox error={submission.error} retry={() => void submission.refetch()} />;
  const s = submission.data;
  return (
    <section className="feature-section">
      <h3>{t('assignment.title')}</h3>
      {!!history.data?.length && (
        <details>
          <summary>{t('assignment.history', { n: history.data.length })}</summary>
          {history.data.map((h) => (
            <article className="notice" key={h.id}>
              <small>{dateTime(h.created_at)}</small>
              <p className="pre-wrap">{h.content}</p>
              {h.feedback && <p>{t('assignment.instructorSaid', { text: h.feedback })}</p>}
            </article>
          ))}
        </details>
      )}
      {s && (
        <>
          <Badge value={s.status} />{' '}
          <small className="muted">
            {t('plan.submittedAt', { date: dateTime(s.submittedAt) })}
          </small>
          {s.score != null && s.status !== 'SUBMITTED' && (
            <p>{t('assignment.score', { n: s.score })}</p>
          )}
          {s.feedback && (
            <div className="notice">
              <b>{t('assignment.feedback')}</b>
              <p>{s.feedback}</p>
            </div>
          )}
        </>
      )}
      {s?.status === 'ACCEPTED' ? (
        <Success>{t('assignment.accepted')}</Success>
      ) : (
        <form
          key={s?.submittedAt || 'new'}
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            send.mutate({
              enrollmentId,
              content: f.get('content'),
              attachmentUrl:
                attachment ?? (String(f.get('attachmentUrl') || '') || s?.attachmentUrl || null),
            });
          }}
        >
          {draft.initial && draft.initial !== s?.content && (
            <p className="notice" role="status">
              {t('assignment.draftRestored')}
            </p>
          )}
          <Field label={t('assignment.answer')}>
            <textarea
              name="content"
              rows={6}
              required
              maxLength={20000}
              defaultValue={draft.initial ?? s?.content}
              onChange={(e) => draft.save(e.target.value)}
            />
          </Field>
          {s?.attachmentUrl?.startsWith('/api/v1/media/resources/') && (
            <ProtectedDownload url={s.attachmentUrl} />
          )}
          <Field label={t('assignment.file')}>
            <input
              type="file"
              accept=".pdf,.txt"
              disabled={uploading}
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                setUploading(true);
                setUploadError(null);
                try {
                  const form = new FormData();
                  form.set('file', file);
                  form.set('purpose', 'ASSIGNMENT');
                  form.set('courseId', courseId);
                  const resource = await api<{ url: string }>('/media/resources', {
                    method: 'POST',
                    body: form,
                  });
                  setAttachment(resource.url);
                } catch (e) {
                  setUploadError(e);
                } finally {
                  setUploading(false);
                }
              }}
            />
          </Field>
          {attachment && <p className="notice success">{t('assignment.fileUploaded')}</p>}
          {!!uploadError && <ErrorBox error={uploadError} />}{' '}
          {uploading && <p role="status">{t('assignment.uploading')}</p>}
          <Field label={t('assignment.link')}>
            <input
              name="attachmentUrl"
              type="url"
              maxLength={2000}
              placeholder="https://…"
              defaultValue={s?.attachmentUrl?.startsWith('/api/') ? '' : s?.attachmentUrl}
            />
          </Field>
          {send.error && <ErrorBox error={send.error} />}
          <Submit busy={send.isPending || uploading}>
            {s ? t('assignment.update') : t('assignment.send')}
          </Submit>
        </form>
      )}
    </section>
  );
}

export function AssignmentGrading({ courseId, lessonId }: { courseId: string; lessonId: string }) {
  const [page, setPage] = useState(0);
  const client = useQueryClient();
  const path = `/courses/${courseId}/lessons/${lessonId}/assignment/submissions`;
  const submissions = useQuery({
    queryKey: ['assignment-grading', lessonId, page],
    queryFn: ({ signal }) =>
      api<Page<AssignmentSubmission>>(`${path}?page=${page}&size=10`, { signal }),
  });
  const grade = useMutation({
    mutationFn: ({
      id,
      ...data
    }: {
      id: string;
      status: string;
      score: number | null;
      feedback: string;
      revision?: number;
    }) => api(`${path}/${id}`, { method: 'PUT', body: body(data) }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['assignment-grading', lessonId] });
      void client.invalidateQueries({ queryKey: ['grading-queue'] });
      void client.invalidateQueries({ queryKey: ['grading-summary'] });
    },
    onError: () => void client.invalidateQueries({ queryKey: ['assignment-grading', lessonId] }),
  });
  if (submissions.isPending) return <Loading />;
  if (submissions.error) return <ErrorBox error={submissions.error} />;
  return (
    <>
      {grade.error && <ErrorBox error={grade.error} />}{' '}
      {submissions.data?.content.length ? (
        submissions.data.content.map((s) => (
          <article className="feature-section" key={s.id}>
            <h3>{s.studentName}</h3>
            <Badge value={s.status} />
            <div className="prose">
              <ReactMarkdown>{s.content}</ReactMarkdown>
            </div>
            {s.attachmentUrl?.startsWith('/api/v1/media/resources/') ? (
              <ProtectedDownload url={s.attachmentUrl} />
            ) : (
              safeUrl(s.attachmentUrl) && (
                <a href={safeUrl(s.attachmentUrl)} target="_blank" rel="noreferrer">
                  {t('grading.openLink')}
                </a>
              )
            )}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                grade.mutate({
                  id: s.id,
                  status: String(f.get('status')),
                  score: f.get('score') ? Number(f.get('score')) : null,
                  feedback: String(f.get('feedback') || ''),
                  revision: s.revision,
                });
              }}
            >
              <Field label={t('grading.decisionFor', { name: s.studentName })}>
                <select
                  name="status"
                  defaultValue={s.status === 'CHANGES_REQUESTED' ? 'CHANGES_REQUESTED' : 'ACCEPTED'}
                >
                  <option value="ACCEPTED">{t('grading.accept')}</option>
                  <option value="CHANGES_REQUESTED" disabled={s.status === 'ACCEPTED'}>
                    {t('grading.requestChanges')}
                  </option>
                </select>
              </Field>
              <Field label={t('grading.scoreFor', { name: s.studentName })}>
                <input name="score" type="number" min={0} max={100} defaultValue={s.score} />
              </Field>
              <Field label={t('grading.feedbackFor', { name: s.studentName })}>
                <textarea name="feedback" maxLength={10000} defaultValue={s.feedback} />
              </Field>
              <Submit busy={grade.isPending}>{t('grading.save')}</Submit>
            </form>
          </article>
        ))
      ) : (
        <Empty title={t('grading.lessonEmptyTitle')} text={t('grading.lessonEmptyText')} />
      )}
      <Pagination page={page} pages={submissions.data?.totalPages || 0} onChange={setPage} />
    </>
  );
}

export function LessonNotes({
  enrollmentId,
  lessonId,
  sectionId,
  position,
  onSeek,
  timestamped = true,
}: {
  enrollmentId: string;
  lessonId: string;
  sectionId: string;
  position: number;
  onSeek: (position: number) => void;
  /** Video lessons attach the current playback time to new notes. */
  timestamped?: boolean;
}) {
  const client = useQueryClient();
  const [editing, setEditing] = useState<LessonNote>();
  const path = `/progress/${enrollmentId}/notes`;
  const notes = useQuery({
    queryKey: ['notes', enrollmentId, lessonId],
    queryFn: ({ signal }) => api<LessonNote[]>(`${path}?lessonId=${lessonId}`, { signal }),
  });
  const save = useMutation({
    mutationFn: (content: string) =>
      api(`${path}${editing ? `/${editing.id}` : ''}`, {
        method: editing ? 'PUT' : 'POST',
        body: body({
          lessonId,
          sectionId,
          positionSeconds: editing?.positionSeconds ?? Math.floor(position),
          content,
        }),
      }),
    onSuccess: () => {
      setEditing(undefined);
      void client.invalidateQueries({ queryKey: ['notes', enrollmentId, lessonId] });
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => api(`${path}/${id}`, { method: 'DELETE' }),
    onSuccess: () => void client.invalidateQueries({ queryKey: ['notes', enrollmentId, lessonId] }),
  });
  return (
    <section className="feature-section">
      <h3>{t('notes.title')}</h3>
      <p className="muted">
        {t('notes.private')}
        {timestamped &&
          ` ${t('notes.attachedAt', { time: `${Math.floor(position / 60)}:${String(Math.floor(position) % 60).padStart(2, '0')}` })}`}
      </p>
      <form
        key={editing?.id || String(save.isSuccess)}
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate(String(new FormData(e.currentTarget).get('content')));
        }}
      >
        <Field label={t('notes.field')}>
          <textarea
            name="content"
            required
            maxLength={10000}
            rows={3}
            defaultValue={editing?.content}
          />
        </Field>
        <Submit busy={save.isPending}>{editing ? t('notes.update') : t('notes.add')}</Submit>
        {editing && (
          <button type="button" className="text-button" onClick={() => setEditing(undefined)}>
            {t('common.cancel')}
          </button>
        )}
      </form>
      {save.error && <ErrorBox error={save.error} />}{' '}
      {remove.error && <ErrorBox error={remove.error} />}{' '}
      {notes.isPending ? (
        <Loading />
      ) : notes.error ? (
        <ErrorBox error={notes.error} />
      ) : (
        notes.data?.map((note) => (
          <article key={note.id} className="note-item">
            <button className="text-button" onClick={() => onSeek(note.positionSeconds)}>
              {Math.floor(note.positionSeconds / 60)}:
              {String(note.positionSeconds % 60).padStart(2, '0')}
            </button>
            <p>{note.content}</p>
            <div className="form-actions">
              <button className="text-button" onClick={() => setEditing(note)}>
                {t('notes.edit')}
              </button>
              <button
                className="text-button danger"
                disabled={remove.isPending}
                onClick={() => remove.mutate(note.id)}
              >
                {t('notes.delete')}
              </button>
            </div>
          </article>
        ))
      )}
    </section>
  );
}

export function CourseDiscussion({
  courseId,
  lessonId,
  instructorId,
}: {
  courseId: string;
  lessonId?: string;
  instructorId?: string;
}) {
  const { session } = useAuth();
  const client = useQueryClient();
  const [page, setPage] = useState(0);
  const [query, setQuery] = useState('');
  const [unanswered, setUnanswered] = useState(false);
  const [open, setOpen] = useState<CourseQuestion>();
  const path = `/courses/${courseId}/questions`;
  const questions = useQuery({
    queryKey: ['questions', courseId, lessonId, page, query, unanswered],
    queryFn: ({ signal }) =>
      api<Page<CourseQuestion>>(
        `${path}?page=${page}&size=10&query=${encodeURIComponent(query)}&unanswered=${unanswered}${lessonId ? `&lessonId=${lessonId}` : ''}`,
        { signal },
      ),
  });
  const replies = useQuery({
    queryKey: ['replies', open?.id],
    queryFn: ({ signal }) => api<QuestionReply[]>(`${path}/${open!.id}/replies`, { signal }),
    enabled: !!open,
  });
  const refresh = () => {
    void client.invalidateQueries({ queryKey: ['questions', courseId] });
    if (open) void client.invalidateQueries({ queryKey: ['replies', open.id] });
  };
  const ask = useMutation({
    mutationFn: (data: unknown) => api<CourseQuestion>(path, { method: 'POST', body: body(data) }),
    onSuccess: (question) => {
      setOpen(question);
      refresh();
    },
  });
  const reply = useMutation({
    mutationFn: (content: string) =>
      api(`${path}/${open!.id}/replies`, { method: 'POST', body: body({ content }) }),
    onSuccess: refresh,
  });
  const accept = useMutation({
    mutationFn: (id: string) => api(`${path}/${open!.id}/accepted/${id}`, { method: 'PUT' }),
    onSuccess: (_, id) => {
      setOpen((current) => (current ? { ...current, acceptedReplyId: id } : current));
      refresh();
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => api(`${path}/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      setOpen(undefined);
      refresh();
    },
  });
  return (
    <section className="feature-section">
      <h3>{t('learning.tabQuestions')}</h3>
      <div className="form-grid">
        <Field label={t('qa.search')}>
          <input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(0);
            }}
          />
        </Field>
        <label className="checkbox-field">
          <input
            type="checkbox"
            checked={unanswered}
            onChange={(e) => {
              setUnanswered(e.target.checked);
              setPage(0);
            }}
          />
          {t('qa.unansweredOnly')}
        </label>
      </div>
      {questions.isPending ? (
        <Loading />
      ) : questions.error ? (
        <ErrorBox error={questions.error} />
      ) : (
        questions.data?.content.map((question) => (
          <button
            className="discussion-question"
            key={question.id}
            onClick={() => setOpen(question)}
          >
            <strong>{question.title}</strong>
            <span>
              {question.authorName} · {t('qa.replies', { n: question.replyCount })}
              {question.acceptedReplyId ? ` · ${t('qa.solved')}` : ''}
            </span>
          </button>
        ))
      )}
      <Pagination page={page} pages={questions.data?.totalPages || 0} onChange={setPage} />
      {open && (
        <article className="question-thread">
          <h4>{open.title}</h4>
          <p>{open.content}</p>
          {replies.isPending ? (
            <Loading />
          ) : replies.error ? (
            <ErrorBox error={replies.error} />
          ) : (
            replies.data?.map((r) => (
              <div className="note-item" key={r.id}>
                <b>
                  {r.authorName} {r.instructor ? `· ${t('qa.instructor')}` : ''}
                </b>
                <p>{r.content}</p>
                {open.acceptedReplyId === r.id ? (
                  <Badge value="ACCEPTED" />
                ) : (
                  (session?.user.id === open.authorId ||
                    session?.user.id === instructorId ||
                    session?.user.role === 'ADMIN') && (
                    <button className="text-button" onClick={() => accept.mutate(r.id)}>
                      {t('qa.accept')}
                    </button>
                  )
                )}
              </div>
            ))
          )}
          <form
            key={`${open.id}-${reply.isSuccess}`}
            onSubmit={(e) => {
              e.preventDefault();
              reply.mutate(String(new FormData(e.currentTarget).get('content')));
            }}
          >
            <Field label={t('qa.yourReply')}>
              <textarea name="content" required maxLength={10000} />
            </Field>
            <Submit busy={reply.isPending}>{t('qa.sendReply')}</Submit>
          </form>
          {(session?.user.id === open.authorId ||
            session?.user.id === instructorId ||
            session?.user.role === 'ADMIN') && (
            <button
              className="text-button danger"
              disabled={remove.isPending}
              onClick={() => {
                if (window.confirm(t('qa.confirmDelete'))) remove.mutate(open.id);
              }}
            >
              {t('qa.delete')}
            </button>
          )}
        </article>
      )}
      {[ask.error, reply.error, accept.error, remove.error].filter(Boolean).map((error, i) => (
        <ErrorBox error={error} key={i} />
      ))}
      <details>
        <summary>{t('qa.ask')}</summary>
        <form
          key={String(ask.isSuccess)}
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            ask.mutate({
              lessonId: lessonId || null,
              title: f.get('title'),
              content: f.get('content'),
            });
          }}
        >
          <Field label={t('qa.titleField')}>
            <input name="title" required maxLength={200} />
          </Field>
          <Field label={t('qa.detailField')}>
            <textarea name="content" required maxLength={10000} rows={4} />
          </Field>
          <Submit busy={ask.isPending}>{t('qa.submit')}</Submit>
        </form>
      </details>
    </section>
  );
}

export function CourseStudents({ courseId }: { courseId: string }) {
  const { session } = useAuth();
  const [page, setPage] = useState(0);
  const client = useQueryClient();
  const students = useQuery({
    queryKey: ['course-students', courseId, page],
    queryFn: ({ signal }) =>
      api<Page<RosterRow>>(`/enrollments/courses/${courseId}/students?page=${page}&size=20`, {
        signal,
      }),
  });
  const revoke = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      api(`/enrollments/admin/${id}/revoke`, { method: 'POST', body: body({ reason }) }),
    onSuccess: () => void client.invalidateQueries({ queryKey: ['course-students', courseId] }),
  });
  return (
    <section className="panel">
      <h2>{t('roster.title')}</h2>
      {revoke.error && <ErrorBox error={revoke.error} />}{' '}
      {students.isPending ? (
        <Loading />
      ) : students.error ? (
        <ErrorBox error={students.error} />
      ) : (
        <>
          <p>{t('roster.count', { n: students.data?.totalElements || 0 })}</p>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>{t('grading.colStudent')}</th>
                  <th>{t('plan.colStatus')}</th>
                  <th>{t('roster.progress')}</th>
                  <th>{t('roster.lastAccess')}</th>
                  {session?.user.role === 'ADMIN' && <th>{t('roster.action')}</th>}
                </tr>
              </thead>
              <tbody>
                {students.data?.content.map(({ enrollment: e, studentName, email }) => (
                  <tr key={e.id}>
                    <td>
                      {studentName}
                      <small className="muted"> {email}</small>
                    </td>
                    <td>
                      <Badge value={e.status} />
                    </td>
                    <td>
                      <progress value={e.progressPercentage || 0} max={100} />
                      <span>
                        {' '}
                        {t('grades.percent', { n: Math.round(e.progressPercentage || 0) })} ·{' '}
                        {t('dashboard.lessonsDone', {
                          done: e.completedLessons,
                          total: e.totalLessons,
                        })}
                      </span>
                    </td>
                    <td>{e.lastAccessedAt ? date(e.lastAccessedAt) : t('roster.notStarted')}</td>
                    {session?.user.role === 'ADMIN' && (
                      <td>
                        <button
                          className="text-button danger"
                          disabled={revoke.isPending || !['ACTIVE', 'COMPLETED'].includes(e.status)}
                          onClick={() => {
                            const reason = window.prompt(t('roster.revokeReason'));
                            if (reason?.trim()) revoke.mutate({ id: e.id, reason });
                          }}
                        >
                          {t('roster.revoke')}
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={page} pages={students.data?.totalPages || 0} onChange={setPage} />
        </>
      )}
    </section>
  );
}

export function ProtectedDownload({ url }: { url: string }) {
  const [error, setError] = useState<unknown>();
  return (
    <>
      <button
        className="text-button"
        onClick={async () => {
          try {
            const blob = await fetchResource(url);
            const link = document.createElement('a');
            link.href = URL.createObjectURL(blob);
            link.download = t('assignment.downloadName');
            link.click();
            setTimeout(() => URL.revokeObjectURL(link.href), 10000);
          } catch (e) {
            setError(e);
          }
        }}
      >
        {t('assignment.download')}
      </button>
      {!!error && <ErrorBox error={error} />}
    </>
  );
}
