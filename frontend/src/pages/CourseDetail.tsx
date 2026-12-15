import { WishButton, RecommendedCourses } from './Platform';
import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ClipboardCheck,
  Clock,
  FileText,
  ListChecks,
  Globe,
  GraduationCap,
  LockKeyhole,
  Play,
  Star,
  Trash2,
  Users,
} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import { api, body, date, lessonTypes, levels, money, number } from '../api';
import { useAuth } from '../auth';
import type { Course, Lesson, Page, Review, Enrollment } from '../types';
import {
  Avatar,
  Badge,
  Cover,
  Empty,
  ErrorBox,
  Field,
  Loading,
  Modal,
  Pagination,
  Submit,
} from '../ui';
import VideoPlayer from '../VideoPlayer';
import { UpcomingWork } from './PlanWidgets';
import { t } from '../i18n';

const lessonTypeIcons = {
  VIDEO: Play,
  ARTICLE: FileText,
  QUIZ: ListChecks,
  ASSIGNMENT: ClipboardCheck,
};

export default function CourseDetail() {
  const { courseId } = useParams();
  const { session } = useAuth();
  const client = useQueryClient();
  const navigate = useNavigate();
  const join = useMutation({
    mutationFn: () => api<Enrollment>(`/enrollments/free/${courseId}`, { method: 'POST' }),
    onSuccess: (e) => {
      void client.invalidateQueries({ queryKey: ['enrollments'] });
      void client.invalidateQueries({ queryKey: ['enrolled', courseId] });
      navigate(`/learn/${e.id}`);
    },
  });
  const [reviewPage, setReviewPage] = useState(0);
  const [preview, setPreview] = useState<Lesson>();
  const [showTrailer, setShowTrailer] = useState(false);
  const course = useQuery({
    queryKey: ['course', courseId],
    queryFn: ({ signal }) => api<Course>(`/courses/${courseId}`, { signal }),
  });
  const reviews = useQuery({
    queryKey: ['reviews', courseId, reviewPage],
    queryFn: ({ signal }) =>
      api<Page<Review>>(`/reviews/course/${courseId}?page=${reviewPage}&size=5`, { signal }),
  });
  const enrollment = useQuery({
    queryKey: ['enrolled', courseId, session?.user.id],
    queryFn: ({ signal }) => api<boolean>(`/enrollments/course/${courseId}/check`, { signal }),
    enabled: !!session,
  });
  // The student's own enrollment record, so the page can link straight into the course player.
  const mine = useQuery({
    queryKey: ['enrollments', 'course', courseId, session?.user.id],
    queryFn: ({ signal }) =>
      api<Enrollment | null>(`/enrollments/course/${courseId}/mine`, { signal }),
    enabled: !!session && enrollment.data === true,
  });
  const own =
    mine.data && ['ACTIVE', 'COMPLETED'].includes(mine.data.status) ? mine.data : undefined;
  const review = useMutation({
    mutationFn: (data: unknown) =>
      api(`/reviews/course/${courseId}`, { method: 'POST', body: body(data) }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['reviews', courseId] });
      void client.invalidateQueries({ queryKey: ['course', courseId] });
    },
  });
  const moderate = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      api(`/courses/admin/reviews/${id}/remove`, { method: 'POST', body: body({ reason }) }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['reviews', courseId] });
      void client.invalidateQueries({ queryKey: ['course', courseId] });
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => api(`/reviews/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['reviews', courseId] });
      void client.invalidateQueries({ queryKey: ['course', courseId] });
    },
  });
  if (course.isPending) return <Loading />;
  if (course.error) return <ErrorBox error={course.error} retry={() => void course.refetch()} />;
  const c = course.data!;
  const owner = session && (c.instructorId === session.user.id || session.user.role === 'ADMIN');
  const price = c.discountPrice ?? c.price;
  function addReview(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    review.mutate({ rating: Number(f.get('rating')), comment: f.get('comment') });
  }
  return (
    <>
      <Link className="back-link" to="/catalog">
        <ArrowLeft size={16} /> {t('detail.back')}
      </Link>
      <div className="course-detail-layout">
        <div>
          <div className="detail-category">
            {c.categoryName} <span>•</span> {levels[c.level]}
          </div>
          <h1 className="detail-title">{c.title}</h1>
          <p className="detail-description">{c.shortDescription}</p>
          {c.targetAudience && (
            <section className="panel">
              <h2>{t('detail.audience')}</h2>
              <p className="pre-wrap">{c.targetAudience}</p>
            </section>
          )}
          <div className="detail-meta">
            {c.totalReviews ? (
              <span className="rating">
                <Star size={16} fill="currentColor" /> {(c.averageRating || 0).toFixed(1)}{' '}
                <small>({t('detail.reviewCount', { n: number(c.totalReviews) })})</small>
              </span>
            ) : (
              <span>
                <Star size={16} /> {t('detail.notRated')}
              </span>
            )}
            <span>
              <Users size={16} /> {t('detail.studentCount', { n: number(c.totalEnrollments || 0) })}
            </span>
            <span>
              <Globe size={16} /> {c.language}
            </span>
          </div>
          <div className="instructor-line">
            <Avatar name={c.instructorName || t('detail.instructorFallback')} />
            <div>
              <small>{t('detail.instructorLabel')}</small>
              <strong>
                {c.instructorId ? (
                  <Link to={`/instructors/${c.instructorId}`}>{c.instructorName}</Link>
                ) : (
                  c.instructorName
                )}
              </strong>
            </div>
          </div>
          {!!c.outcomes?.length && (
            <section className="panel outcomes">
              <h2>{t('detail.outcomes')}</h2>
              <div className="outcomes-grid">
                {c.outcomes.map((o, i) => (
                  <p key={i}>
                    <Check size={17} />
                    {o}
                  </p>
                ))}
              </div>
            </section>
          )}
          <section className="detail-section">
            <h2>{t('detail.about')}</h2>
            <div className="prose">
              <ReactMarkdown>{c.description || c.shortDescription}</ReactMarkdown>
            </div>
            {!!c.requirements?.length && (
              <>
                <h3>{t('detail.requirements')}</h3>
                <ul>
                  {c.requirements.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              </>
            )}
          </section>
          {own && session?.user.role === 'STUDENT' && <UpcomingWork courseId={c.id} />}
          <section className="detail-section">
            <div className="section-heading">
              <h2>{t('detail.curriculum')}</h2>
              <span>
                {t('detail.outline', {
                  sections: c.sections?.length || 0,
                  lessons: c.sections?.reduce((n, s) => n + (s.lessons?.length || 0), 0) || 0,
                })}
              </span>
            </div>
            {c.sections?.map((section, i) => (
              <details className="curriculum" key={section.id} open={i === 0}>
                <summary>
                  <span>{String(i + 1).padStart(2, '0')}</span>
                  {section.title}
                  <small>{t('detail.lessonCount', { n: section.lessons?.length || 0 })}</small>
                </summary>
                <div>
                  {section.lessons?.map((lesson) => (
                    <button
                      className="lesson-row"
                      key={lesson.id}
                      disabled={!lesson.previewAllowed && !owner && !enrollment.data}
                      onClick={() =>
                        own ? navigate(`/learn/${own.id}?lesson=${lesson.id}`) : setPreview(lesson)
                      }
                    >
                      {lesson.previewAllowed || owner || enrollment.data ? (
                        (() => {
                          const Icon = lessonTypeIcons[lesson.type] || Play;
                          return <Icon size={15} />;
                        })()
                      ) : (
                        <LockKeyhole size={15} />
                      )}
                      <span>{lesson.title}</span>
                      <small>
                        {lesson.previewAllowed ? t('detail.preview') : lessonTypes[lesson.type]}
                      </small>
                      {!!lesson.durationSeconds && (
                        <small>
                          {t('detail.minutesShort', { n: Math.ceil(lesson.durationSeconds / 60) })}
                        </small>
                      )}
                    </button>
                  ))}
                </div>
              </details>
            ))}
            {!c.sections?.length && <p className="muted">{t('detail.noLessons')}</p>}
          </section>
          <section className="detail-section">
            <h2>{t('detail.reviewsTitle')}</h2>
            {reviews.isPending ? (
              <Loading />
            ) : reviews.error ? (
              <ErrorBox error={reviews.error} />
            ) : (
              <>
                {reviews.data?.content.map((r) => (
                  <article className="review" key={r.id}>
                    <div className="review-heading">
                      <Avatar
                        name={r.studentName || t('detail.studentFallback')}
                        src={r.studentAvatarUrl}
                      />
                      <div>
                        <strong>{r.studentName}</strong>
                        <small>{date(r.createdAt)}</small>
                      </div>
                      <span className="rating">{'★'.repeat(r.rating)}</span>
                      {session?.user.role === 'ADMIN' && session.user.adminScope !== 'SUPPORT' && (
                        <button
                          className="text-button danger"
                          disabled={moderate.isPending}
                          onClick={() => {
                            const reason = window.prompt(t('detail.moderateReason'));
                            if (reason) moderate.mutate({ id: r.id, reason });
                          }}
                        >
                          {t('detail.moderate')}
                        </button>
                      )}
                      {session?.user.id === r.studentId && (
                        <button
                          className="icon-button danger"
                          aria-label={t('detail.deleteReview')}
                          disabled={remove.isPending}
                          onClick={() => {
                            if (window.confirm(t('detail.confirmDelete'))) remove.mutate(r.id);
                          }}
                        >
                          <Trash2 size={16} />
                        </button>
                      )}
                    </div>
                    <p>{r.comment}</p>
                  </article>
                ))}
                {!reviews.data?.content.length && <p className="muted">{t('detail.noReviews')}</p>}
                <Pagination
                  page={reviewPage}
                  pages={reviews.data?.totalPages || 0}
                  onChange={setReviewPage}
                />
              </>
            )}
            {moderate.error && <ErrorBox error={moderate.error} />}
            {remove.error && <ErrorBox error={remove.error} />}{' '}
            {session?.user.role === 'STUDENT' &&
              enrollment.data &&
              !reviews.data?.content.some((r) => r.studentId === session.user.id) && (
                <form className="panel review-form" onSubmit={addReview}>
                  <h3>{t('detail.shareTitle')}</h3>
                  <Field label={t('detail.ratingLabel')}>
                    <select name="rating">
                      {[5, 4, 3, 2, 1].map((n) => (
                        <option key={n} value={n}>
                          {t('detail.stars', { n })}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label={t('detail.commentLabel')}>
                    <textarea name="comment" maxLength={2000} rows={3} />
                  </Field>
                  {review.error && <ErrorBox error={review.error} />}{' '}
                  {review.isSuccess ? (
                    <p className="success-text">{t('detail.reviewPublished')}</p>
                  ) : (
                    <Submit busy={review.isPending}>{t('detail.submitReview')}</Submit>
                  )}
                </form>
              )}
          </section>
        </div>
        <aside className="purchase-card panel">
          <Cover course={c} />
          <div className="purchase-body">
            <div className="purchase-price">
              <strong>{price === 0 ? t('detail.free') : money(price)}</strong>
              {c.discountPrice != null && c.discountPrice < c.price && <del>{money(c.price)}</del>}
            </div>
            {owner ? (
              <Link className="button primary" to={`/instructor/${c.id}`}>
                {t('detail.edit')} <ArrowRight size={17} />
              </Link>
            ) : enrollment.error ? (
              <ErrorBox error={enrollment.error} retry={() => void enrollment.refetch()} />
            ) : enrollment.data ? (
              <>
                {own && (
                  <div className="learning-progress">
                    <progress
                      max="100"
                      value={own.progressPercentage || 0}
                      aria-label={t('detail.progressLabel')}
                    />
                    <small>
                      {t('detail.progress', {
                        done: own.completedLessons,
                        total: own.totalLessons,
                      })}{' '}
                      <b>{t('grades.percent', { n: Math.round(own.progressPercentage || 0) })}</b>
                    </small>
                  </div>
                )}
                <Link className="button primary" to={own ? `/learn/${own.id}` : '/my-learning'}>
                  {own?.status === 'COMPLETED'
                    ? t('detail.review')
                    : own?.completedLessons
                      ? t('detail.continue')
                      : t('detail.start')}{' '}
                  <ArrowRight size={17} />
                </Link>
              </>
            ) : c.status !== 'PUBLISHED' ? (
              <p className="notice">{t('detail.closed')}</p>
            ) : price === 0 && session ? (
              <button
                className="button primary"
                disabled={join.isPending}
                onClick={() => join.mutate()}
              >
                {join.isPending ? t('detail.joining') : t('detail.joinFree')}{' '}
                <ArrowRight size={17} />
              </button>
            ) : (
              <Link
                className="button primary"
                to={price === 0 ? '/login' : `/checkout/${c.id}`}
                state={price === 0 ? { from: `/courses/${c.id}` } : undefined}
              >
                {price === 0 ? t('detail.join') : t('detail.enroll')} <ArrowRight size={17} />
              </Link>
            )}
            {join.error && <ErrorBox error={join.error} />}
            {!owner && !enrollment.data && <WishButton courseId={c.id} />}
            <p className="purchase-note">{t('detail.selfPacedNote')}</p>
            <div className="purchase-features">
              <span>
                <GraduationCap size={18} /> {t('detail.expert')}
              </span>
              <span>
                <Clock size={18} />{' '}
                {c.durationMinutes
                  ? t('detail.minutesContent', { n: number(c.durationMinutes) })
                  : t('detail.selfPaced')}
              </span>
              <span>
                <Check size={18} /> {t('detail.certificate')}
              </span>
            </div>
            {/* Students only see published courses; the status matters to owners and reviewers. */}
            {c.status !== 'PUBLISHED' && <Badge value={c.status} />}
            {c.previewVideoUrl && (
              <button className="text-button" onClick={() => setShowTrailer(true)}>
                <Play size={15} /> {t('detail.trailer')}
              </button>
            )}
          </div>
        </aside>
      </div>
      <RecommendedCourses courseId={c.id} />
      {showTrailer && c.previewVideoUrl && (
        <Modal title={t('detail.trailerTitle')} onClose={() => setShowTrailer(false)}>
          <VideoPlayer src={c.previewVideoUrl} />
        </Modal>
      )}
      {preview && (
        <Modal title={preview.title} onClose={() => setPreview(undefined)}>
          {preview.videoUrl ? (
            <VideoPlayer src={preview.videoUrl} />
          ) : preview.content ? (
            <div className="prose">
              <ReactMarkdown>{preview.content}</ReactMarkdown>
            </div>
          ) : (
            <Empty title={t('detail.unavailable')} text={t('detail.unavailableText')} />
          )}
        </Modal>
      )}
    </>
  );
}
