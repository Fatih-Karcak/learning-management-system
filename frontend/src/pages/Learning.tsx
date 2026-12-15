import {
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  CheckCircle2,
  ClipboardCheck,
  Compass,
  Download,
  FileText,
  ListChecks,
  Play,
  ShieldCheck,
  type LucideIcon,
} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import { api, body, date, lessonTypes, safeUrl, serverDate } from '../api';
import { useAuth } from '../auth';
import type { Certificate, Course, Deadline, Enrollment, Page, Progress, Material } from '../types';
import {
  Badge,
  Cover,
  Empty,
  ErrorBox,
  Field,
  Loading,
  PageTitle,
  Pagination,
  Submit,
} from '../ui';
import VideoPlayer from '../VideoPlayer';
import { nextLessonId } from '../learning';
import { t } from '../i18n';
import { AssessmentWindow, DueText, useCourseDeadlines } from './Assessments';
import { LessonBookmarks, LessonMaterials, Announcements } from './Platform';
import { QuizLesson, AssignmentLesson, LessonNotes, CourseDiscussion } from './LearningFeatures';

const lessonIcons: Record<keyof typeof lessonTypes, LucideIcon> = {
  VIDEO: Play,
  ARTICLE: FileText,
  QUIZ: ListChecks,
  ASSIGNMENT: ClipboardCheck,
};

type LearningGroup = 'ACTIVE' | 'COMPLETED' | 'INACTIVE';
const groupSort: Record<LearningGroup, string> = {
  ACTIVE: 'recent=true',
  COMPLETED: 'sort=completedAt,desc',
  INACTIVE: 'sort=enrolledAt,desc',
};

/** Paged and filtered on the server, so it stays fast however many courses a student joins. */
export function MyLearning() {
  const [params, setParams] = useSearchParams();
  const group = (
    ['ACTIVE', 'COMPLETED', 'INACTIVE'].includes(params.get('tab') || '')
      ? params.get('tab')
      : 'ACTIVE'
  ) as LearningGroup;
  const page = Math.max(0, Number(params.get('page')) || 0);
  const q = params.get('q') || '';
  const [query, setQuery] = useState(q);
  const set = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    setParams(next, { replace: true });
  };
  const summary = useQuery({
    queryKey: ['enrollments', 'summary'],
    queryFn: ({ signal }) =>
      api<{ total: number; active: number; completed: number }>('/enrollments/summary', { signal }),
  });
  const items = useQuery({
    queryKey: ['enrollments', 'list', group, page, q],
    queryFn: ({ signal }) =>
      api<Page<Enrollment>>(
        `/enrollments/my?status=${group}&page=${page}&size=12&${groupSort[group]}${q ? `&q=${encodeURIComponent(q)}` : ''}`,
        { signal },
      ),
    placeholderData: (previous) => previous,
  });
  const counts: Record<LearningGroup, number | undefined> = summary.data
    ? {
        ACTIVE: summary.data.active,
        COMPLETED: summary.data.completed,
        INACTIVE: summary.data.total - summary.data.active - summary.data.completed,
      }
    : { ACTIVE: undefined, COMPLETED: undefined, INACTIVE: undefined };
  const none = summary.data?.total === 0;
  return (
    <>
      <PageTitle title={t('myLearning.title')} description={t('myLearning.description')}>
        <Link className="button secondary" to="/catalog">
          <Compass size={17} /> {t('myLearning.findCourse')}
        </Link>
      </PageTitle>
      {summary.error && <ErrorBox error={summary.error} retry={() => void summary.refetch()} />}
      {none ? (
        <Empty title={t('myLearning.emptyTitle')} text={t('myLearning.emptyText')}>
          <Link className="button primary" to="/catalog">
            {t('welcome.explore')} <ArrowRight size={17} />
          </Link>
        </Empty>
      ) : (
        <>
          <div className="filter-row">
            <div className="feature-tabs" role="group" aria-label={t('myLearning.groupFilter')}>
              {(['ACTIVE', 'COMPLETED', 'INACTIVE'] as const)
                .filter((key) => key !== 'INACTIVE' || !!counts.INACTIVE)
                .map((key) => (
                  <button
                    key={key}
                    className={`button ${group === key ? 'primary' : 'secondary'}`}
                    aria-pressed={group === key}
                    onClick={() => set({ tab: key === 'ACTIVE' ? null : key, page: null })}
                  >
                    {t(`myLearning.group.${key}`)}
                    {counts[key] != null && <span className="count-pill">{counts[key]}</span>}
                  </button>
                ))}
            </div>
            <form
              className="search-form"
              role="search"
              onSubmit={(e) => {
                e.preventDefault();
                set({ q: query.trim() || null, page: null });
              }}
            >
              <input
                type="search"
                aria-label={t('myLearning.search')}
                placeholder={t('myLearning.search')}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <button className="button secondary small">{t('catalog.search')}</button>
            </form>
          </div>
          {items.isPending ? (
            <Loading />
          ) : items.error ? (
            <ErrorBox error={items.error} retry={() => void items.refetch()} />
          ) : items.data.content.length ? (
            <>
              <div className="course-grid" aria-busy={items.isFetching}>
                {items.data.content.map((e) => (
                  <EnrollmentCard key={e.id} enrollment={e} />
                ))}
              </div>
              <Pagination
                page={page}
                pages={items.data.totalPages}
                onChange={(n) => set({ page: n ? String(n) : null })}
              />
            </>
          ) : (
            <p className="empty-inline">
              {q ? t('myLearning.noMatch', { q }) : t(`myLearning.groupEmpty.${group}`)}
            </p>
          )}
        </>
      )}
    </>
  );
}
function EnrollmentCard({ enrollment: e }: { enrollment: Enrollment }) {
  const open = ['ACTIVE', 'COMPLETED'].includes(e.status);
  return (
    <article className="course-card">
      <Cover
        course={{ title: e.courseTitle, thumbnailUrl: e.courseThumbnailUrl, categoryName: '' }}
      />
      <div className="course-card-body">
        <Badge value={e.status} />
        <h3>{e.courseTitle}</h3>
        <p className="instructor">{e.instructorName}</p>
        <div className="learning-progress">
          <progress
            max="100"
            value={e.progressPercentage || 0}
            aria-label={t('dashboard.courseProgress')}
          />
          <small>
            {t('dashboard.lessonsDone', { done: e.completedLessons, total: e.totalLessons })}{' '}
            <b>{t('grades.percent', { n: Math.round(e.progressPercentage || 0) })}</b>
          </small>
        </div>
        {open ? (
          <div className="card-actions">
            <Link
              className={`button ${e.status === 'ACTIVE' ? 'primary' : 'secondary'}`}
              to={`/learn/${e.id}`}
            >
              {e.status === 'COMPLETED'
                ? t('learning.review')
                : e.completedLessons
                  ? t('dashboard.continue')
                  : t('learning.start')}{' '}
              <ArrowRight size={16} />
            </Link>
            {e.status === 'COMPLETED' && (
              <Link className="button secondary" to={`/certificates?enrollment=${e.id}`}>
                <Award size={16} /> {t('learning.certificate')}
              </Link>
            )}
          </div>
        ) : (
          <p className="muted">
            {t('learning.inaccessible')} <Link to="/payments">{t('route.payments')}</Link> ·{' '}
            <Link to="/support">{t('route.support')}</Link>
          </p>
        )}
      </div>
    </article>
  );
}
export function Learning() {
  const { enrollmentId } = useParams();
  const [params, setParams] = useSearchParams();
  const client = useQueryClient();
  const [position, setPosition] = useState(0);
  const [seekTo, setSeekTo] = useState<{ seconds: number; nonce: number }>();
  const [playbackError, setPlaybackError] = useState<unknown>();
  const playbackQueue = useRef<Promise<unknown>>(Promise.resolve());
  const enrollment = useQuery({
    queryKey: ['enrollment', enrollmentId],
    queryFn: ({ signal }) => api<Enrollment>(`/enrollments/${enrollmentId}`, { signal }),
    // No timed polling: every action on this page refreshes progress itself, and returning to
    // the tab refetches (saves ~8 requests per minute per learner).
  });
  const course = useQuery({
    queryKey: ['course', enrollment.data?.courseId],
    queryFn: ({ signal }) => api<Course>(`/courses/${enrollment.data!.courseId}`, { signal }),
    enabled: !!enrollment.data,
  });
  const progress = useQuery({
    queryKey: ['progress', enrollmentId],
    queryFn: ({ signal }) => api<Progress[]>(`/progress/${enrollmentId}`, { signal }),
  });
  const lessons =
    course.data?.sections?.flatMap((s) =>
      (s.lessons || []).map((l) => ({ ...l, sectionId: s.id, sectionTitle: s.title })),
    ) || [];
  const nextLesson = lessons.find(
    (l) =>
      l.id ===
      nextLessonId(
        lessons.map((x) => x.id),
        progress.data || [],
      ),
  );
  const lesson = lessons.find((l) => l.id === params.get('lesson')) || nextLesson;
  useEffect(() => {
    if (!params.get('lesson') && lesson && course.data && progress.data)
      setParams({ lesson: lesson.id }, { replace: true });
  }, [params, lesson, course.data, progress.data, setParams]);
  const current = progress.data?.find((p) => p.lessonId === lesson?.id);
  const lessonIndex = lesson ? lessons.findIndex((l) => l.id === lesson.id) : -1;
  const lessonTop = useRef<HTMLElement>(null);
  const openLesson = (id: string) => {
    setParams({ lesson: id });
    // Bring the new lesson into view; otherwise the student stays at the bottom of the old one.
    lessonTop.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const deadlines = useCourseDeadlines(enrollment.data?.courseId);
  const materials = useQuery({
    queryKey: ['materials', enrollment.data?.courseId, lesson?.id],
    queryFn: ({ signal }) =>
      api<Material[]>(`/courses/${enrollment.data!.courseId}/lessons/${lesson!.id}/materials`, {
        signal,
      }),
    enabled: !!lesson && !!enrollment.data,
  });

  useEffect(() => {
    setPosition(0);
    setSeekTo(undefined);
    setPlaybackError(null);
  }, [lesson?.id]);
  const refreshProgress = () => {
    void client.invalidateQueries({ queryKey: ['progress', enrollmentId] });
    void client.invalidateQueries({ queryKey: ['enrollment', enrollmentId] });
    void client.invalidateQueries({ queryKey: ['enrollments'] });
  };
  const update = useMutation({
    mutationFn: ({
      lessonId,
      sectionId,
      watchedSeconds,
      completed,
    }: {
      lessonId: string;
      sectionId: string;
      watchedSeconds?: number;
      completed?: boolean;
    }) =>
      api<Progress>(`/progress/${enrollmentId}/lesson/${lessonId}`, {
        method: 'PUT',
        body: body({ sectionId, watchedSeconds, completed }),
      }),
    onSuccess: (_saved, input) => {
      refreshProgress();
      const index = lessons.findIndex((l) => l.id === input.lessonId);
      if (input.completed && index >= 0 && index + 1 < lessons.length)
        openLesson(lessons[index + 1].id);
    },
  });
  if (enrollment.error || course.error || progress.error)
    return (
      <ErrorBox
        error={enrollment.error || course.error || progress.error}
        retry={() => {
          void enrollment.refetch();
          void course.refetch();
          void progress.refetch();
        }}
      />
    );
  if (enrollment.isPending || course.isPending || progress.isPending) return <Loading />;
  const e = enrollment.data!;
  if (!['ACTIVE', 'COMPLETED'].includes(e.status))
    return (
      <Empty title={t('learning.inactiveTitle')} text={t('learning.inactiveText')}>
        <Link to="/payments" className="button primary">
          {t('route.payments')}
        </Link>
      </Empty>
    );
  return (
    <>
      <Link className="back-link" to="/my-learning">
        <ArrowLeft size={16} /> {t('myLearning.title')}
      </Link>
      <PageTitle
        title={e.courseTitle}
        description={t('learning.instructor', { name: e.instructorName })}
      >
        <div className="course-completion">
          <strong>{t('grades.percent', { n: Math.round(e.progressPercentage || 0) })}</strong>
          <span>
            {t('dashboard.lessonsDone', { done: e.completedLessons, total: e.totalLessons })}
          </span>
          <progress value={e.progressPercentage || 0} max="100" />
        </div>
      </PageTitle>
      {e.status === 'COMPLETED' && (
        <div className="notice success" role="status">
          <Award size={19} />
          <span>
            {t('learning.completedNotice')}{' '}
            <Link to={`/certificates?enrollment=${e.id}`}>{t('learning.viewCertificate')}</Link> ·{' '}
            <Link to={`/courses/${e.courseId}`}>{t('learning.rateCourse')}</Link>
          </span>
        </div>
      )}
      <div className="learning-layout">
        <section className="lesson-content panel" ref={lessonTop}>
          {lesson ? (
            <>
              <div className="lesson-heading">
                <span className="eyebrow">
                  {lesson.sectionTitle} · {lessonTypes[lesson.type]}
                </span>
                <h2>{lesson.title}</h2>
              </div>
              {lesson.videoUrl && (
                <VideoPlayer
                  key={lesson.id}
                  src={lesson.videoUrl}
                  initialTime={
                    Number(params.get('time')) ||
                    current?.positionSeconds ||
                    current?.watchedSeconds ||
                    0
                  }
                  captions={materials.data?.filter((m) => m.type === 'SUBTITLE')}
                  seekTo={seekTo}
                  onPosition={setPosition}
                  onPlayback={(seconds, playing) => {
                    const path = `/progress/${enrollmentId}/lesson/${lesson.id}/playback`;
                    const data = { sectionId: lesson.sectionId, positionSeconds: seconds, playing };
                    playbackQueue.current = playbackQueue.current
                      .catch(() => {})
                      .then(async () => {
                        const saved = await api<Progress>(path, {
                          method: 'POST',
                          body: body(data),
                          keepalive: true,
                        });
                        setPlaybackError(null);
                        client.setQueryData<Progress[]>(['progress', enrollmentId], (old) => [
                          ...(old || []).filter((p) => p.lessonId !== saved.lessonId),
                          saved,
                        ]);
                        if (saved.status === 'COMPLETED') refreshProgress();
                      })
                      .catch((error) => setPlaybackError(error));
                  }}
                />
              )}
              {lesson.type === 'VIDEO' && !lesson.videoUrl && (
                <p role="status" className="notice">
                  {t('learning.noVideo')}
                </p>
              )}
              <div className="prose">
                <ReactMarkdown>
                  {lesson.content || (lesson.videoUrl ? '' : t('learning.noContent'))}
                </ReactMarkdown>
              </div>
              {!!playbackError && <ErrorBox error={playbackError} />}
              {(lesson.type === 'QUIZ' || lesson.type === 'ASSIGNMENT') && (
                <AssessmentWindow courseId={e.courseId} lessonId={lesson.id} type={lesson.type} />
              )}
              {lesson.type === 'QUIZ' && (
                <QuizLesson
                  key={lesson.id}
                  courseId={e.courseId}
                  lessonId={lesson.id}
                  enrollmentId={e.id}
                  onCompleted={refreshProgress}
                />
              )}
              {lesson.type === 'ASSIGNMENT' && (
                <AssignmentLesson
                  key={lesson.id}
                  courseId={e.courseId}
                  lessonId={lesson.id}
                  enrollmentId={e.id}
                  onCompleted={refreshProgress}
                />
              )}
              {update.error && <ErrorBox error={update.error} />}
              <div className="lesson-footer">
                {current?.status === 'COMPLETED' ? (
                  <span className="success-text">
                    <CheckCircle2 size={18} /> {t('learning.lessonDone')}
                  </span>
                ) : lesson.type === 'ARTICLE' ? (
                  <button
                    className="button primary"
                    disabled={update.isPending || e.status !== 'ACTIVE'}
                    onClick={() =>
                      update.mutate({
                        lessonId: lesson.id,
                        sectionId: lesson.sectionId,
                        completed: true,
                      })
                    }
                  >
                    {lessonIndex + 1 < lessons.length
                      ? t('learning.completeAndNext')
                      : t('learning.completeLast')}{' '}
                    <CheckCircle2 size={17} />
                  </button>
                ) : (
                  <p className="muted">
                    {lesson.type === 'VIDEO'
                      ? t('learning.videoRule')
                      : lesson.type === 'QUIZ'
                        ? t('learning.quizRule')
                        : t('learning.assignmentRule')}
                  </p>
                )}
                <div className="lesson-pager">
                  {lessonIndex > 0 && (
                    <button
                      className="button secondary"
                      onClick={() => openLesson(lessons[lessonIndex - 1].id)}
                    >
                      <ArrowLeft size={16} /> {t('learning.previousLesson')}
                    </button>
                  )}
                  {lessonIndex + 1 < lessons.length && (
                    <button
                      className={`button ${current?.status === 'COMPLETED' ? 'primary' : 'secondary'}`}
                      onClick={() => openLesson(lessons[lessonIndex + 1].id)}
                    >
                      {t('learning.nextLesson')} <ArrowRight size={16} />
                    </button>
                  )}
                </div>
              </div>
              <LessonTools
                key={`tools-${lesson.id}`}
                tabs={[
                  {
                    id: 'notes',
                    label: t('learning.tabNotes'),
                    content: (
                      <>
                        {lesson.type === 'VIDEO' && lesson.videoUrl && (
                          <LessonBookmarks
                            enrollmentId={e.id}
                            lessonId={lesson.id}
                            sectionId={lesson.sectionId}
                            position={position}
                            onSeek={(seconds) => setSeekTo({ seconds, nonce: Date.now() })}
                          />
                        )}
                        <LessonNotes
                          enrollmentId={e.id}
                          lessonId={lesson.id}
                          sectionId={lesson.sectionId}
                          position={lesson.videoUrl ? position : 0}
                          timestamped={!!lesson.videoUrl}
                          onSeek={(seconds) => setSeekTo({ seconds, nonce: Date.now() })}
                        />
                      </>
                    ),
                  },
                  {
                    id: 'resources',
                    label: t('learning.tabResources'),
                    content: <LessonMaterials courseId={e.courseId} lessonId={lesson.id} />,
                  },
                  {
                    id: 'questions',
                    label: t('learning.tabQuestions'),
                    content: (
                      <CourseDiscussion
                        courseId={e.courseId}
                        lessonId={lesson.id}
                        instructorId={course.data?.instructorId}
                      />
                    ),
                  },
                  {
                    id: 'announcements',
                    label: t('learning.tabAnnouncements'),
                    content: <Announcements courseId={e.courseId} />,
                  },
                ]}
              />
            </>
          ) : (
            <Empty title={t('learning.noLessonsTitle')} text={t('learning.noLessonsText')} />
          )}
        </section>
        <aside className="lesson-sidebar panel">
          <h3>{t('learning.contents')}</h3>
          {course.data?.sections?.map((section) => (
            <div className="lesson-group" key={section.id}>
              <h4>
                {section.title}
                <small>
                  {
                    (section.lessons || []).filter(
                      (l) =>
                        progress.data?.find((p) => p.lessonId === l.id)?.status === 'COMPLETED',
                    ).length
                  }
                  /{section.lessons?.length || 0}
                </small>
              </h4>
              {section.lessons?.map((l) => {
                const done =
                  progress.data?.find((p) => p.lessonId === l.id)?.status === 'COMPLETED';
                const Icon = done ? CheckCircle2 : lessonIcons[l.type] || Play;
                return (
                  <button
                    key={l.id}
                    className={`lesson-nav ${l.id === lesson?.id ? 'selected' : ''} ${done ? 'done' : ''}`}
                    aria-current={l.id === lesson?.id ? 'step' : undefined}
                    onClick={() => openLesson(l.id)}
                  >
                    <Icon size={17} aria-label={done ? t('status.COMPLETED') : undefined} />
                    <span>
                      {l.title}
                      <small>
                        {lessonTypes[l.type]}
                        {l.durationSeconds
                          ? ` · ${t('common.minutesShort', { n: Math.ceil(l.durationSeconds / 60) })}`
                          : ''}
                        <DueMark
                          deadline={deadlines.data?.find((d) => d.lessonId === l.id)}
                          done={done}
                        />
                      </small>
                    </span>
                  </button>
                );
              })}
            </div>
          ))}
        </aside>
      </div>
    </>
  );
}
/** Small due line under a quiz or assignment in the course outline. */
function DueMark({ deadline, done }: { deadline?: Deadline; done: boolean }) {
  if (!deadline?.dueAt || done) return null;
  const overdue = serverDate(deadline.dueAt).getTime() < Date.now();
  return (
    <span className={`due-mark ${overdue ? 'overdue' : ''}`}>
      <DueText dueAt={deadline.dueAt} />
    </span>
  );
}
type LessonTool = { id: string; label: string; content: ReactNode };
/**
 * Secondary lesson tools in tabs, so the lesson itself stays the focus of the page instead of
 * being followed by a long stack of forms.
 */
function LessonTools({ tabs }: { tabs: LessonTool[] }) {
  const [selected, setSelected] = useState(tabs[0].id);
  const id = useId();
  const move = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const delta = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!delta) return;
    const next = tabs[(index + delta + tabs.length) % tabs.length];
    setSelected(next.id);
    document.getElementById(`${id}-${next.id}-tab`)?.focus();
  };
  return (
    <div className="lesson-tools">
      <div className="tab-list" role="tablist" aria-label={t('learning.tools')}>
        {tabs.map((tab, index) => (
          <button
            key={tab.id}
            id={`${id}-${tab.id}-tab`}
            role="tab"
            type="button"
            aria-selected={selected === tab.id}
            aria-controls={`${id}-${tab.id}`}
            tabIndex={selected === tab.id ? 0 : -1}
            onClick={() => setSelected(tab.id)}
            onKeyDown={(event) => move(event, index)}
          >
            {tab.label}
          </button>
        ))}
      </div>
      {tabs.map((tab) => (
        <div
          key={tab.id}
          id={`${id}-${tab.id}`}
          role="tabpanel"
          aria-labelledby={`${id}-${tab.id}-tab`}
          className="tab-panel"
          hidden={selected !== tab.id}
        >
          {selected === tab.id && tab.content}
        </div>
      ))}
    </div>
  );
}
function CertificateCard({ enrollmentId }: { enrollmentId: string }) {
  const cert = useQuery({
    queryKey: ['certificate', enrollmentId],
    queryFn: ({ signal }) =>
      api<Certificate>(`/enrollments/${enrollmentId}/certificate`, { signal }),
  });
  return (
    <div className="panel certificate-panel">
      {cert.isPending ? (
        <Loading />
      ) : cert.error ? (
        <ErrorBox error={cert.error} retry={() => void cert.refetch()} />
      ) : (
        cert.data && <CertificateView certificate={cert.data} />
      )}
    </div>
  );
}
function CertificateView({ certificate: c }: { certificate: Certificate }) {
  return (
    <>
      <div className="certificate-art">
        <Award size={52} />
        <span className="eyebrow">{t('cert.eyebrow')}</span>
        <h2>{c.courseTitle}</h2>
        <p>{c.studentName}</p>
        <small>
          {c.instructorName} · {date(c.issuedAt)}
        </small>
        <div className="certificate-code">{c.verificationCode}</div>
      </div>
      <div className="form-actions">
        {safeUrl(c.pdfUrl) && (
          <a
            href={safeUrl(c.pdfUrl)}
            className="button primary"
            target="_blank"
            rel="noopener noreferrer"
          >
            <Download size={17} /> {t('cert.downloadPdf')}
          </a>
        )}
        <Link
          className="button secondary"
          to={`/certificates/verify/${encodeURIComponent(c.verificationCode)}`}
        >
          <ShieldCheck size={17} /> {t('cert.verify')}
        </Link>
      </div>
    </>
  );
}
export function Certificates() {
  const { session } = useAuth();
  const { code } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [page, setPage] = useState(0);
  const enrollmentId = params.get('enrollment');
  const enrolled = useQuery({
    queryKey: ['cert-enrollments', page],
    queryFn: ({ signal }) =>
      api<Page<Enrollment>>(
        `/enrollments/my?status=COMPLETED&size=12&page=${page}&sort=completedAt,desc`,
        { signal },
      ),
    enabled: !!session && !code && !enrollmentId,
  });
  const verified = useQuery({
    queryKey: ['verify-certificate', code],
    queryFn: ({ signal }) =>
      api<Certificate>(`/enrollments/certificates/verify/${encodeURIComponent(code!)}`, { signal }),
    enabled: !!code,
    retry: false,
  });
  function verify(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    navigate(`/certificates/verify/${encodeURIComponent(String(f.get('code')).trim())}`);
  }
  return (
    <>
      <PageTitle
        eyebrow={t('cert.pageEyebrow')}
        title={t('cert.pageTitle')}
        description={t('cert.pageDescription')}
      />
      {code ? (
        <section className="panel narrow">
          {verified.isPending ? (
            <Loading />
          ) : verified.error ? (
            <ErrorBox error={verified.error} />
          ) : (
            verified.data && (
              <>
                <div className="notice success">
                  <ShieldCheck size={20} /> {t('cert.verified')}
                </div>
                <CertificateView certificate={verified.data} />
              </>
            )
          )}
          <Link className="back-link" to="/certificates">
            <ArrowLeft size={16} /> {t('cert.back')}
          </Link>
        </section>
      ) : (
        <>
          {enrollmentId && session ? (
            <CertificateCard enrollmentId={enrollmentId} />
          ) : session ? (
            enrolled.isPending ? (
              <Loading />
            ) : enrolled.error ? (
              <ErrorBox error={enrolled.error} />
            ) : (
              <>
                <div className="certificate-grid">
                  {enrolled.data?.content.map((e) => (
                    <CertificateCard key={e.id} enrollmentId={e.id} />
                  ))}
                </div>
                {!enrolled.data?.content.length && (
                  <Empty title={t('cert.emptyTitle')} text={t('cert.emptyText')}>
                    <Link to="/my-learning" className="button primary">
                      {t('cert.goLearning')}
                    </Link>
                  </Empty>
                )}
                <Pagination page={page} pages={enrolled.data?.totalPages || 0} onChange={setPage} />
              </>
            )
          ) : null}
          <section className="panel verify-panel">
            <ShieldCheck size={32} />
            <div>
              <h2>{t('cert.verifyTitle')}</h2>
              <p>{t('cert.verifyText')}</p>
              <form onSubmit={verify}>
                <Field label={t('cert.code')}>
                  <input name="code" required placeholder={t('cert.codePlaceholder')} />
                </Field>
                <Submit busy={false}>{t('cert.verifySubmit')}</Submit>
              </form>
            </div>
          </section>
        </>
      )}
    </>
  );
}
