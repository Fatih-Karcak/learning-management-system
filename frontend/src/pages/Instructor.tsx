import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Copy,
  FileVideo,
  Image,
  Inbox,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import { api, body, levels, number, safeUrl, uploadWithProgress } from '../api';
import { CoursePicker } from '../CoursePicker';
import { t } from '../i18n';
import type { Category, Course, Media, Page, QueueSummary, Workspace } from '../types';
import VideoPlayer from '../VideoPlayer';
import CourseWorkspace from './Workspace';
import { VideoOperations } from './Platform';
import RichTextEditor from '../RichTextEditor';
import { CourseInvitations, TemplateLauncher } from './CourseAuthoring';
import {
  Badge,
  Cover,
  Empty,
  ErrorBox,
  Field,
  Loading,
  Modal,
  PageTitle,
  Pagination,
  priceLabel,
  Submit,
  Success,
} from '../ui';

type StudioGroup = 'REVISION' | 'DRAFT' | 'PENDING_REVIEW' | 'PUBLISHED' | 'ARCHIVED';
const studioGroups: StudioGroup[] = [
  'REVISION',
  'DRAFT',
  'PENDING_REVIEW',
  'PUBLISHED',
  'ARCHIVED',
];
type StudioSummary = {
  total: number;
  published: number;
  draft: number;
  revision: number;
  pending_review: number;
  archived: number;
  students: number;
  average_rating?: number | null;
};
const groupCount = (s: StudioSummary, g: StudioGroup) =>
  ({
    REVISION: s.revision,
    DRAFT: s.draft,
    PENDING_REVIEW: s.pending_review,
    PUBLISHED: s.published,
    ARCHIVED: s.archived,
  })[g];

/** The studio lists one group at a time, filtered and paged on the server. */
export function Instructor() {
  const [params, setParams] = useSearchParams();
  const summary = useQuery({
    queryKey: ['own-courses', 'summary'],
    queryFn: ({ signal }) => api<StudioSummary>('/courses/mine/summary', { signal }),
  });
  const grading = useQuery({
    queryKey: ['grading-summary'],
    queryFn: ({ signal }) => api<QueueSummary>('/courses/assessments/grading/summary', { signal }),
  });
  const firstGroup =
    (summary.data && studioGroups.find((g) => groupCount(summary.data!, g) > 0)) || 'PUBLISHED';
  const requested = params.get('group') as StudioGroup | null;
  const group = requested && studioGroups.includes(requested) ? requested : firstGroup;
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
  const courses = useQuery({
    queryKey: ['own-courses', group, page, q],
    queryFn: ({ signal }) =>
      api<Page<Course>>(
        `/courses/mine?group=${group}&page=${page}&size=12&sort=createdAt,desc${q ? `&q=${encodeURIComponent(q)}` : ''}`,
        { signal },
      ),
    enabled: !!summary.data && summary.data.total > 0,
    placeholderData: (previous) => previous,
  });
  const s = summary.data;
  return (
    <>
      <PageTitle title={t('studio.title')} description={t('studio.description')}>
        <TemplateLauncher />
        <Link className="button primary" to="/instructor/new">
          <Plus size={18} /> {t('studio.newCourse')}
        </Link>
      </PageTitle>
      <CourseInvitations />
      {summary.isPending ? (
        <Loading />
      ) : summary.error ? (
        <ErrorBox error={summary.error} retry={() => void summary.refetch()} />
      ) : s && s.total > 0 ? (
        <>
          <div className="stats-grid">
            <div className="stat-card plain">
              <div>
                <strong>{s.published}</strong>
                <p>{t('studio.statPublished')}</p>
              </div>
            </div>
            <div className="stat-card plain">
              <div>
                <strong>{s.students}</strong>
                <p>{t('studio.statStudents')}</p>
              </div>
            </div>
            <Link className="stat-card" to="/instructor/grading">
              <span className="stat-icon">
                <Inbox size={21} />
              </span>
              <div>
                <strong>{grading.data ? grading.data.waiting : '—'}</strong>
                <p>{t('grading.waitingStat')}</p>
              </div>
            </Link>
            <div className="stat-card plain">
              <div>
                <strong>{s.average_rating != null ? number(s.average_rating) : '—'}</strong>
                <p>{t('studio.statRating')}</p>
              </div>
            </div>
          </div>
          <div className="filter-row">
            <div className="feature-tabs" role="group" aria-label={t('studio.groupFilter')}>
              {studioGroups
                .filter((g) => groupCount(s, g) > 0 || g === group)
                .map((g) => (
                  <button
                    key={g}
                    className={`button ${group === g ? 'primary' : 'secondary'}`}
                    aria-pressed={group === g}
                    onClick={() => set({ group: g, page: null })}
                  >
                    {t(`studio.group.${g}`)}
                    <span className="count-pill">{groupCount(s, g)}</span>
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
                aria-label={t('studio.search')}
                placeholder={t('studio.search')}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <button className="button secondary small">{t('catalog.search')}</button>
            </form>
          </div>
          {group === 'REVISION' && <p className="muted">{t('studio.revisionHint')}</p>}
          {courses.isPending ? (
            <Loading />
          ) : courses.error ? (
            <ErrorBox error={courses.error} retry={() => void courses.refetch()} />
          ) : courses.data.content.length ? (
            <>
              <div className="course-grid" aria-busy={courses.isFetching}>
                {courses.data.content.map((c) => (
                  <article className="course-card" key={c.id}>
                    <Cover course={c} />
                    <div className="course-card-body">
                      <Badge value={c.status} />
                      <h3>{c.title}</h3>
                      {c.reviewFeedback && c.status !== 'PUBLISHED' && (
                        <p className="feedback-snippet">“{c.reviewFeedback}”</p>
                      )}
                      <div className="card-bottom">
                        <span>{t('studio.students', { n: c.totalEnrollments || 0 })}</span>
                        <strong>{priceLabel(c)}</strong>
                      </div>
                      <div className="card-actions">
                        <Link className="button secondary" to={`/instructor/${c.id}`}>
                          {t('studio.edit')} <ArrowRight size={16} />
                        </Link>
                        {c.status === 'PUBLISHED' && (
                          <Link className="button secondary" to={`/courses/${c.id}`}>
                            {t('studio.coursePage')}
                          </Link>
                        )}
                      </div>
                    </div>
                  </article>
                ))}
              </div>
              <Pagination
                page={page}
                pages={courses.data.totalPages}
                onChange={(n) => set({ page: n ? String(n) : null })}
              />
            </>
          ) : (
            <p className="empty-inline">
              {q ? t('myLearning.noMatch', { q }) : t('studio.groupEmpty')}
            </p>
          )}
        </>
      ) : (
        <Empty title={t('studio.emptyTitle')} text={t('studio.emptyText')}>
          <Link className="button primary" to="/instructor/new">
            <Plus size={17} /> {t('studio.create')}
          </Link>
        </Empty>
      )}
    </>
  );
}
function CourseForm({ course, onSaved }: { course?: Course; onSaved: (c: Course) => void }) {
  const [error, setError] = useState<unknown>();
  const [busy, setBusy] = useState(false);
  const categories = useQuery({
    queryKey: ['categories'],
    queryFn: ({ signal }) => api<Category[]>('/courses/categories', { signal }),
  });
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const values = Object.fromEntries(f);
    const price = Number(f.get('price'));
    const discountPrice =
      f.get('discountPrice') === '' ? undefined : Number(f.get('discountPrice'));
    if (discountPrice !== undefined && discountPrice > price) {
      setError(new Error(t('courseForm.discountTooHigh')));
      return;
    }
    setBusy(true);
    setError(null);
    const data = {
      ...values,
      price,
      discountPrice,
      categoryId: course ? undefined : Number(f.get('categoryId')),
      requirements: String(f.get('requirements') || '')
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean),
      outcomes: String(f.get('outcomes') || '')
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean),
    };
    try {
      const result = await api<Course>(course ? `/courses/${course.id}` : '/courses', {
        method: course ? 'PUT' : 'POST',
        body: body(data),
      });
      onSaved(result);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="panel editor-form" onSubmit={submit}>
      <h2>{t('courseForm.title')}</h2>
      <Field label={t('courseForm.courseTitle')}>
        <input
          name="title"
          minLength={10}
          maxLength={200}
          required
          defaultValue={course?.title}
          placeholder={t('courseForm.courseTitlePlaceholder')}
        />
      </Field>
      <Field label={t('courseForm.short')} hint={t('courseForm.shortHint')}>
        <textarea
          name="shortDescription"
          rows={2}
          required
          maxLength={500}
          defaultValue={course?.shortDescription}
        />
      </Field>
      <Field label={t('courseForm.audience')}>
        <textarea
          name="targetAudience"
          rows={3}
          maxLength={2000}
          defaultValue={course?.targetAudience}
        />
      </Field>
      <Field label={t('courseForm.description')} hint={t('courseForm.descriptionHint')}>
        <RichTextEditor name="description" rows={6} required defaultValue={course?.description} />
      </Field>
      <div className="form-grid">
        <Field label={t('courseForm.price')}>
          <input
            name="price"
            type="number"
            min="0"
            step="0.01"
            required
            defaultValue={course?.price ?? 0}
          />
        </Field>
        <Field
          label={t('courseForm.discount')}
          hint={
            course?.discountPrice != null
              ? t('courseForm.discountRemoveHint')
              : t('courseForm.optional')
          }
        >
          <input
            name="discountPrice"
            type="number"
            min="0"
            step="0.01"
            defaultValue={course?.discountPrice ?? ''}
          />
        </Field>
        {!course && (
          <Field label={t('catalog.category')}>
            <select name="categoryId" required defaultValue="">
              <option value="" disabled>
                {t('courseForm.chooseCategory')}
              </option>
              {categories.data?.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label={t('catalog.level')}>
          <select name="level" defaultValue={course?.level || 'ALL_LEVELS'}>
            {Object.entries(levels).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </Field>
        {!course && (
          <Field label={t('courseForm.language')}>
            <input name="language" defaultValue="Türkçe" required />
          </Field>
        )}
      </div>
      <Field label={t('courseForm.thumbnail')}>
        <input
          name="thumbnailUrl"
          type="url"
          defaultValue={course?.thumbnailUrl}
          placeholder="https://…"
        />
      </Field>
      {!course && (
        <Field label={t('courseForm.previewVideo')}>
          <input name="previewVideoUrl" type="url" placeholder="https://…" />
        </Field>
      )}
      <div className="form-grid">
        <Field label={t('courseForm.requirements')} hint={t('courseForm.requirementsHint')}>
          <textarea name="requirements" rows={4} defaultValue={course?.requirements?.join('\n')} />
        </Field>
        <Field label={t('courseForm.outcomes')} hint={t('courseForm.outcomesHint')}>
          <textarea name="outcomes" rows={4} defaultValue={course?.outcomes?.join('\n')} />
        </Field>
      </div>
      {categories.error && (
        <ErrorBox error={categories.error} retry={() => void categories.refetch()} />
      )}{' '}
      {!!error && <ErrorBox error={error} />}
      <Submit busy={busy}>
        {course ? t('courseForm.saveChanges') : t('courseForm.createDraft')}
      </Submit>
    </form>
  );
}
export function Editor() {
  const { courseId } = useParams();
  return courseId ? <CourseWorkspace courseId={courseId} /> : <CreateCourseView />;
}
function CreateCourseView() {
  const navigate = useNavigate();
  const client = useQueryClient();
  return (
    <>
      <Link className="back-link" to="/instructor">
        <ArrowLeft size={16} /> {t('route.myCourses')}
      </Link>
      <PageTitle
        eyebrow={t('studio.eyebrow')}
        title={t('courseForm.createTitle')}
        description={t('courseForm.createDescription')}
      />
      <CourseForm
        onSaved={(course) => {
          client.setQueryData(['course', course.id], course);
          void client.invalidateQueries({ queryKey: ['own-courses'] });
          navigate(`/instructor/${course.id}`, { replace: true });
        }}
      />
    </>
  );
}
export function MediaLibrary() {
  const client = useQueryClient();
  const [params] = useSearchParams();
  const [page, setPage] = useState(0);
  const [error, setError] = useState<unknown>();
  const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState('');
  const [kind, setKind] = useState('image');
  const [selectedCourse, setSelectedCourse] = useState(params.get('course') || '');
  const [inspect, setInspect] = useState<string>();
  const media = useQuery({
    queryKey: ['media', page],
    queryFn: ({ signal }) =>
      api<Page<Media>>(`/media/my?size=12&page=${page}&sort=createdAt,desc`, { signal }),
    refetchInterval: (q) =>
      q.state.data?.content.some((m) => m.status === 'PROCESSING') ? 10000 : false,
  });
  // Lessons come from the editable workspace, not the published course: a video can be attached
  // to a lesson that has not been published yet, and the attachment is written there anyway.
  const workspace = useQuery({
    queryKey: ['workspace', selectedCourse],
    queryFn: ({ signal }) => api<Workspace>(`/courses/${selectedCourse}/workspace`, { signal }),
    enabled: !!selectedCourse,
  });
  const [progress, setProgress] = useState<{ name: string; percent: number }>();
  const transfer = useRef<AbortController | null>(null);
  // Leaving the page aborts a running upload: ask first instead of losing it silently.
  useEffect(() => {
    if (!busy) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = t('media.leaveWarning');
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [busy]);
  useEffect(() => () => transfer.current?.abort(), []);
  const details = useQuery({
    queryKey: ['media-item', inspect],
    queryFn: ({ signal }) => api<Media>(`/media/${inspect}`, { signal }),
    enabled: !!inspect,
    refetchInterval: (q) => (q.state.data?.status === 'PROCESSING' ? 3000 : false),
  });
  const remove = useMutation({
    mutationFn: (id: string) => api(`/media/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['media'] });
      setSuccess(t('studio.fileDeleted'));
    },
  });
  async function upload(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const values = new FormData(form);
    const files = values.getAll('file').filter((f): f is File => f instanceof File && f.size > 0);
    if (!files.length) return;
    if (files.length > 20) {
      setError(new Error(t('media.tooMany')));
      return;
    }
    if (files.length > 1 && values.get('lessonId')) {
      setError(new Error(t('media.multiWithLesson')));
      return;
    }
    const max = kind === 'image' ? 10 * 1024 * 1024 : 2 * 1024 * 1024 * 1024;
    if (files.some((f) => f.size > max)) {
      setError(new Error(t('media.tooLarge')));
      return;
    }
    setBusy(true);
    setError(null);
    setSuccess('');
    let uploadedCount = 0;
    try {
      for (const file of files) {
        setSuccess(
          t('media.uploadingFile', { n: uploadedCount + 1, total: files.length, name: file.name }),
        );
        const data = new FormData();
        data.set('file', file);
        if (values.get('courseId')) data.set('courseId', String(values.get('courseId')));
        transfer.current = new AbortController();
        setProgress({ name: file.name, percent: 0 });
        const uploaded = await uploadWithProgress<Media>(
          `/media/${kind}`,
          data,
          (fraction) => setProgress({ name: file.name, percent: Math.round(fraction * 100) }),
          transfer.current.signal,
        );
        uploadedCount++;
        if (kind === 'video' && values.get('lessonId')) {
          const id = String(values.get('lessonId'));
          const workspace = await api<import('../types').Workspace>(
            `/courses/${selectedCourse}/workspace`,
          );
          const lesson = workspace.document.course.sections
            ?.flatMap((s) => s.lessons)
            .find((l) => l.id === id);
          if (!lesson) throw new Error(t('media.lessonMissing'));
          lesson.videoUrl = uploaded.streamUrl;
          lesson.durationSeconds = uploaded.durationSeconds || 0;
          lesson.type = 'VIDEO';
          await api(`/courses/${selectedCourse}/workspace`, {
            method: 'PUT',
            body: body({ revision: workspace.revision, document: workspace.document }),
          });
          void client.invalidateQueries({ queryKey: ['workspace', selectedCourse] });
        }
        void client.invalidateQueries({ queryKey: ['media'] });
        void client.invalidateQueries({ queryKey: ['workspace-media'] });
        void client.invalidateQueries({ queryKey: ['video-picker'] });
      }
      setSuccess(t('media.uploaded', { n: uploadedCount }));
      form.reset();
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') {
        setSuccess(t('media.cancelled', { n: uploadedCount }));
        return;
      }
      setError(
        new Error(
          `${t('media.partial', { n: uploadedCount, total: files.length })} ${e instanceof Error ? e.message : t('media.uploadFailed')}`,
        ),
      );
    } finally {
      setBusy(false);
      setProgress(undefined);
      transfer.current = null;
    }
  }
  async function copy(url?: string) {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setSuccess(t('media.copied'));
    } catch {
      setError(new Error(t('media.copyFailed')));
    }
  }
  return (
    <>
      <PageTitle
        eyebrow={t('media.eyebrow')}
        title={t('media.title')}
        description={t('media.description')}
      />
      <section className="panel">
        <h2>
          <Upload size={20} /> {t('media.uploadNew')}
        </h2>
        <form onSubmit={upload}>
          <div className="form-grid">
            <Field label={t('media.kind')}>
              <select value={kind} onChange={(e) => setKind(e.target.value)}>
                <option value="image">{t('media.kindImage')}</option>
                <option value="video">{t('media.kindVideo')}</option>
              </select>
            </Field>
            <CoursePicker
              source="/courses/mine"
              name="courseId"
              label={t('media.course')}
              emptyLabel={t('media.noCourse')}
              value={selectedCourse}
              onChange={(id) => setSelectedCourse(id)}
            />
            <Field
              label={t('media.lesson')}
              hint={kind === 'video' ? t('media.lessonHint') : undefined}
            >
              <select name="lessonId" key={`${selectedCourse}-${kind}`}>
                <option value="">{t('media.noLesson')}</option>
                {workspace.data?.document.course.sections
                  ?.flatMap((s) => s.lessons || [])
                  .filter((l) => kind !== 'video' || ['VIDEO', 'ARTICLE'].includes(l.type))
                  .map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.title}
                    </option>
                  ))}
              </select>
            </Field>
            <Field label={t('media.choose')}>
              <input
                key={kind}
                name="file"
                type="file"
                multiple
                accept={kind === 'image' ? 'image/*' : 'video/*'}
                required
              />
            </Field>
          </div>
          {workspace.isFetching && <p className="muted">{t('media.lessonsLoading')}</p>}
          {!!error && <ErrorBox error={error} />}
          {progress && (
            <div className="upload-progress" role="status">
              <span>{t('media.progress', { name: progress.name, percent: progress.percent })}</span>
              <progress max={100} value={progress.percent} aria-label={progress.name} />
            </div>
          )}
          <div className="form-actions">
            <Submit busy={busy}>{busy ? t('media.uploading') : t('media.upload')}</Submit>
            {busy && (
              <button
                type="button"
                className="button secondary"
                onClick={() => transfer.current?.abort()}
              >
                {t('media.cancel')}
              </button>
            )}
          </div>
        </form>
        {workspace.error && <ErrorBox error={workspace.error} />}
      </section>
      <VideoOperations />
      {success && <Success>{success}</Success>}
      {remove.error && <ErrorBox error={remove.error} />}
      <div className="section-heading">
        <h2>{t('media.mine')}</h2>
        <button className="text-button" onClick={() => void media.refetch()}>
          {t('studio.refresh')}
        </button>
      </div>
      {media.isPending ? (
        <Loading />
      ) : media.error ? (
        <ErrorBox error={media.error} retry={() => void media.refetch()} />
      ) : media.data?.content.length ? (
        <>
          <div className="media-grid">
            {media.data.content.map((m) => (
              <article className="panel media-card" key={m.id}>
                <div className="media-preview">
                  {safeUrl(m.thumbnailUrl || (m.type === 'IMAGE' ? m.streamUrl : undefined)) ? (
                    <img src={safeUrl(m.thumbnailUrl || m.streamUrl)} alt={m.originalFileName} />
                  ) : m.type === 'VIDEO' ? (
                    <FileVideo size={36} />
                  ) : (
                    <Image size={36} />
                  )}
                </div>
                <Badge value={m.status} />
                <h3>{m.originalFileName}</h3>
                <p>
                  {(m.sizeBytes / 1024 / 1024).toFixed(1)} MB{' '}
                  {m.durationSeconds
                    ? ` · ${t('media.minutes', { n: Math.ceil(m.durationSeconds / 60) })}`
                    : ''}
                </p>
                {m.failureReason && <p className="error-text">{m.failureReason}</p>}
                <div className="form-actions">
                  <button className="button secondary small" onClick={() => setInspect(m.id)}>
                    {t('media.details')}
                  </button>
                  <button
                    className="icon-button"
                    aria-label={t('media.copyLink')}
                    disabled={m.status !== 'READY'}
                    onClick={() => void copy(m.streamUrl)}
                  >
                    <Copy size={17} />
                  </button>
                  <button
                    className="icon-button danger"
                    aria-label={t('media.deleteFile', { name: m.originalFileName })}
                    disabled={remove.isPending}
                    onClick={() => {
                      if (window.confirm(t('media.confirmDelete'))) remove.mutate(m.id);
                    }}
                  >
                    <Trash2 size={17} />
                  </button>
                </div>
              </article>
            ))}
          </div>
          <Pagination page={page} pages={media.data.totalPages} onChange={setPage} />
        </>
      ) : (
        <Empty title={t('media.emptyTitle')} text={t('media.emptyText')} />
      )}
      {inspect && (
        <Modal title={t('media.fileDetails')} onClose={() => setInspect(undefined)}>
          {details.isPending ? (
            <Loading />
          ) : details.error ? (
            <ErrorBox error={details.error} />
          ) : (
            details.data && (
              <>
                <h3>{details.data.originalFileName}</h3>
                <Badge value={details.data.status} />
                {details.data.type === 'VIDEO' &&
                  details.data.status === 'READY' &&
                  details.data.streamUrl && <VideoPlayer src={details.data.streamUrl} />}
                {details.data.status === 'PROCESSING' && (
                  <p role="status">{t('media.processing')}</p>
                )}
                {details.data.failureReason && (
                  <ErrorBox error={new Error(details.data.failureReason)} />
                )}
                <Field label={t('media.link')}>
                  <input
                    readOnly
                    value={details.data.streamUrl || ''}
                    onFocus={(e) => e.currentTarget.select()}
                  />
                </Field>
                <p className="muted">{t('media.linkHelp')}</p>
              </>
            )
          )}
        </Modal>
      )}
    </>
  );
}
