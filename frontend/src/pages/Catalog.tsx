import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  ArrowUpRight,
  Award,
  CalendarDays,
  CheckCheck,
  Compass,
  Play,
  Search,
  TrendingUp,
} from 'lucide-react';
import { useAuth } from '../auth';
import { api, date, levels, localDay, number, relativeTime } from '../api';
import { t } from '../i18n';
import { UpcomingWork } from './Assessments';
import type { Category, Course, Enrollment, Page } from '../types';
import { CourseCard, Empty, ErrorBox, Loading, PageTitle, Pagination } from '../ui';
import { WeeklyProgress } from '../WeeklyProgress';

export function InstructorCourses() {
  const { instructorId } = useParams();
  const [page, setPage] = useState(0);
  const courses = useQuery({
    queryKey: ['instructor-courses', instructorId, page],
    queryFn: ({ signal }) =>
      api<Page<Course>>(`/courses/instructor/${instructorId}?page=${page}&size=9`, { signal }),
  });
  return (
    <>
      <PageTitle
        eyebrow={t('catalog.instructorEyebrow')}
        title={courses.data?.content[0]?.instructorName || t('catalog.instructorTitle')}
        description={t('catalog.instructorDescription')}
      />
      {courses.isPending ? (
        <Loading />
      ) : courses.error ? (
        <ErrorBox error={courses.error} retry={() => void courses.refetch()} />
      ) : courses.data?.content.length ? (
        <>
          <div className="course-grid">
            {courses.data.content.map((c) => (
              <CourseCard key={c.id} course={c} />
            ))}
          </div>
          <Pagination page={page} pages={courses.data.totalPages} onChange={setPage} />
        </>
      ) : (
        <Empty title={t('catalog.instructorEmptyTitle')} text={t('catalog.instructorEmptyText')} />
      )}
    </>
  );
}
export function Dashboard() {
  const { session } = useAuth();
  if (session?.user.role === 'ADMIN') return <Navigate to="/admin" replace />;
  if (session?.user.role === 'INSTRUCTOR') return <Navigate to="/instructor" replace />;
  return session ? <StudentDashboard /> : <Welcome />;
}

/** Public landing page for visitors who are not signed in. */
function Welcome() {
  return (
    <>
      <section className="hero">
        <div className="hero-copy">
          <span className="hero-tag">
            <span /> {t('welcome.tag')}
          </span>
          <h1>
            {t('welcome.titleStart')}
            <br />
            {t('welcome.titleMiddle')} <em>{t('welcome.titleEmphasis')}</em>
          </h1>
          <p>{t('welcome.text')}</p>
          <div className="form-actions">
            <Link className="button lime" to="/catalog">
              {t('welcome.explore')} <ArrowUpRight size={18} />
            </Link>
            <Link className="button ghost-light" to="/register">
              {t('welcome.register')}
            </Link>
          </div>
        </div>
      </section>
      <PopularCourses title={t('welcome.featured')} />
    </>
  );
}

type PlanTask = { id: string; title: string; due_date: string; done: boolean };
type LearningSummary = {
  total: number;
  active: number;
  completed: number;
  completed_lessons: number;
};

function StudentDashboard() {
  const { session } = useAuth();
  const summary = useQuery({
    queryKey: ['enrollments', 'summary'],
    queryFn: ({ signal }) => api<LearningSummary>('/enrollments/summary', { signal }),
  });
  // Only the most recently studied courses are needed here, whatever the student's total.
  const recent = useQuery({
    queryKey: ['enrollments', 'recent'],
    queryFn: ({ signal }) =>
      api<Page<Enrollment>>('/enrollments/my?status=ACTIVE&recent=true&size=5', { signal }),
  });
  const plan = useQuery({
    queryKey: ['study-plan'],
    queryFn: ({ signal }) =>
      api<{ tasks: PlanTask[] }>('/enrollments/learning/dashboard', { signal }),
  });
  const active = recent.data?.content || [];
  const [current, ...others] = active;
  const counts = summary.data;
  const today = localDay();
  const upcoming = (plan.data?.tasks || []).filter((task) => !task.done).slice(0, 5);
  const hasCourses = !!counts?.total;
  const description = counts
    ? counts.active
      ? counts.completed
        ? t('dashboard.summaryBoth', { active: counts.active, completed: counts.completed })
        : t('dashboard.summaryActive', { active: counts.active })
      : counts.completed
        ? t('dashboard.summaryCompleted', { completed: counts.completed })
        : t('dashboard.summaryNone')
    : undefined;
  return (
    <>
      <PageTitle
        title={t('dashboard.greeting', { name: session!.user.firstName })}
        description={description}
      />
      {(summary.error || recent.error) && (
        <ErrorBox
          error={summary.error || recent.error}
          retry={() => {
            void summary.refetch();
            void recent.refetch();
          }}
        />
      )}
      {recent.isPending || summary.isPending ? (
        <Loading />
      ) : current ? (
        <section className="resume-card" aria-labelledby="resume-title">
          <div className="resume-copy">
            <span className="eyebrow">{t('dashboard.resumeEyebrow')}</span>
            <h2 id="resume-title">{current.courseTitle}</h2>
            <p>
              {current.instructorName}
              {current.lastAccessedAt && (
                <> · {t('dashboard.lastStudied', { when: relativeTime(current.lastAccessedAt) })}</>
              )}
            </p>
            <div className="resume-progress">
              <progress
                max="100"
                value={current.progressPercentage || 0}
                aria-label={t('dashboard.courseProgress')}
              />
              <span>
                <b>{t('grades.percent', { n: Math.round(current.progressPercentage || 0) })}</b> ·{' '}
                {t('dashboard.lessonsDone', {
                  done: current.completedLessons,
                  total: current.totalLessons,
                })}
              </span>
            </div>
          </div>
          <Link className="button lime" to={`/learn/${current.id}`}>
            <Play size={17} /> {t('dashboard.continue')}
          </Link>
        </section>
      ) : (
        !recent.error && (
          <Empty
            title={t(counts?.completed ? 'dashboard.allDoneTitle' : 'dashboard.noCoursesTitle')}
            text={t('dashboard.noCoursesText')}
          >
            <Link className="button primary" to="/catalog">
              <Compass size={17} /> {t('welcome.explore')}
            </Link>
          </Empty>
        )
      )}
      {hasCourses && counts && (
        <div className="stats-grid three">
          <Link className="stat-card" to="/my-learning">
            <span className="stat-icon">
              <TrendingUp size={21} />
            </span>
            <div>
              <strong>{counts.active}</strong>
              <p>{t('dashboard.statActive')}</p>
            </div>
          </Link>
          <Link className="stat-card" to="/certificates">
            <span className="stat-icon">
              <Award size={21} />
            </span>
            <div>
              <strong>{counts.completed}</strong>
              <p>{t('dashboard.statCompleted')}</p>
            </div>
          </Link>
          <Link className="stat-card" to="/my-learning">
            <span className="stat-icon">
              <CheckCheck size={21} />
            </span>
            <div>
              <strong>{counts.completed_lessons}</strong>
              <p>{t('dashboard.statLessons')}</p>
            </div>
          </Link>
        </div>
      )}
      {hasCourses && <UpcomingWork />}
      {hasCourses && <WeeklyProgress />}
      {hasCourses && (
        <div className="dashboard-columns">
          <section className="panel">
            <div className="section-heading compact">
              <h2>{t('dashboard.otherCourses')}</h2>
              <Link className="inline-link" to="/my-learning">
                {t('plan.seeAll')} <ArrowRight size={16} />
              </Link>
            </div>
            {others.length ? (
              <ul className="plain-list">
                {others.map((e) => (
                  <li key={e.id}>
                    <Link className="progress-row" to={`/learn/${e.id}`}>
                      <span>
                        <b>{e.courseTitle}</b>
                        <small>
                          {t('dashboard.lessonsDone', {
                            done: e.completedLessons,
                            total: e.totalLessons,
                          })}
                        </small>
                      </span>
                      <progress max="100" value={e.progressPercentage || 0} aria-hidden="true" />
                      <span className="progress-value">
                        {t('grades.percent', { n: Math.round(e.progressPercentage || 0) })}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted">
                {current ? t('dashboard.onlyCurrent') : t('dashboard.noActive')}
              </p>
            )}
          </section>
          <section className="panel">
            <div className="section-heading compact">
              <h2>{t('dashboard.studyPlan')}</h2>
              <Link className="inline-link" to="/study-plan">
                {t('dashboard.editPlan')} <ArrowRight size={16} />
              </Link>
            </div>
            {plan.error ? (
              <ErrorBox error={plan.error} retry={() => void plan.refetch()} />
            ) : upcoming.length ? (
              <ul className="plain-list">
                {upcoming.map((task) => (
                  <li key={task.id} className="task-row">
                    <CalendarDays size={17} />
                    <span>{task.title}</span>
                    <small className={task.due_date < today ? 'overdue' : undefined}>
                      {task.due_date < today
                        ? `${t('plan.state.OVERDUE')} · `
                        : task.due_date === today
                          ? `${t('dashboard.today')} · `
                          : ''}
                      {date(task.due_date)}
                    </small>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted">{t('dashboard.noTasks')}</p>
            )}
          </section>
        </div>
      )}
      <PopularCourses
        title={t('dashboard.discoverNext')}
        exclude={new Set(active.map((e) => e.courseId))}
      />
    </>
  );
}

function PopularCourses({ title, exclude }: { title: string; exclude?: Set<string> }) {
  const courses = useQuery({
    queryKey: ['popular'],
    queryFn: ({ signal }) => api<Page<Course>>('/courses/popular?size=9', { signal }),
  });
  const list = (courses.data?.content || []).filter((c) => !exclude?.has(c.id)).slice(0, 3);
  if (courses.isSuccess && !list.length) return null;
  return (
    <section>
      <div className="section-heading">
        <h2>{title}</h2>
        <Link className="inline-link" to="/catalog">
          {t('catalog.allCourses')} <ArrowRight size={17} />
        </Link>
      </div>
      {courses.isPending ? (
        <Loading />
      ) : courses.error ? (
        <ErrorBox error={courses.error} retry={() => void courses.refetch()} />
      ) : (
        <div className="course-grid">
          {list.map((course) => (
            <CourseCard key={course.id} course={course} />
          ))}
        </div>
      )}
    </section>
  );
}
export function Catalog() {
  const categories = useQuery({
    queryKey: ['categories'],
    queryFn: ({ signal }) => api<Category[]>('/courses/categories', { signal }),
  });
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState(params.get('q') || '');
  const q = params.get('q') || '';
  const category = params.get('category') || '';
  const sort = params.get('sort') || 'new';
  const page = Math.max(0, Number(params.get('page')) || 0);
  const level = params.get('level') || '',
    language = params.get('language') || '',
    free = params.get('free') === 'true',
    rating = params.get('rating') || '';
  const advanced = !!(level || language || free || rating || sort === 'rating');
  const filtered = !!(q || category || level || language || free || rating);
  const endpoint = advanced
    ? `/courses/discover?query=${encodeURIComponent(q)}${category ? `&category=${category}` : ''}${level ? `&level=${level}` : ''}${language ? `&language=${encodeURIComponent(language)}` : ''}${free ? '&free=true' : ''}${rating ? `&rating=${rating}` : ''}&order=${sort}`
    : q
      ? `/courses/search?query=${encodeURIComponent(q)}`
      : category
        ? `/courses/category/${encodeURIComponent(category)}?`
        : sort === 'popular'
          ? '/courses/popular?'
          : '/courses?';
  const courses = useQuery({
    queryKey: ['catalog', q, category, sort, page, level, language, free, rating],
    queryFn: ({ signal }) =>
      api<Page<Course>>(
        `${endpoint}${endpoint.endsWith('?') ? '' : '&'}page=${page}&size=9${sort === 'new' ? '&sort=createdAt,desc' : ''}`,
        { signal },
      ),
  });
  function update(key: string, value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key !== 'page') next.delete('page');

    setParams(next);
  }
  function search(e: FormEvent) {
    e.preventDefault();
    update('q', query);
  }
  return (
    <>
      <PageTitle
        eyebrow={t('catalog.eyebrow')}
        title={t('catalog.title')}
        description={t('catalog.description')}
      />
      <div className="catalog-toolbar">
        <form className="search-form" onSubmit={search} role="search">
          <Search size={19} />
          <input
            aria-label={t('catalog.searchLabel')}
            type="search"
            placeholder={t('catalog.searchPlaceholder')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <button className="button primary small">{t('catalog.search')}</button>
        </form>
        <div className="filter-row">
          <select
            aria-label={t('catalog.category')}
            value={category}
            onChange={(e) => update('category', e.target.value)}
          >
            <option value="">{t('catalog.allCategories')}</option>
            {categories.data?.map((c) => (
              <option value={c.id} key={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <select
            aria-label={t('catalog.level')}
            value={level}
            onChange={(e) => update('level', e.target.value)}
          >
            <option value="">{t('catalog.allLevels')}</option>
            {Object.entries(levels).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
          <select
            aria-label={t('catalog.language')}
            value={language}
            onChange={(e) => update('language', e.target.value)}
          >
            <option value="">{t('catalog.allLanguages')}</option>
            <option value="Türkçe">{t('catalog.languageTr')}</option>
            <option value="English">{t('catalog.languageEn')}</option>
          </select>
          <select
            aria-label={t('catalog.minRating')}
            value={rating}
            onChange={(e) => update('rating', e.target.value)}
          >
            <option value="">{t('catalog.allRatings')}</option>
            <option value="4">{t('catalog.ratingAtLeast', { n: number(4) })}</option>
            <option value="4.5">{t('catalog.ratingAtLeast', { n: number(4.5) })}</option>
          </select>
          <label className="checkbox-field">
            <input
              type="checkbox"
              checked={free}
              onChange={(e) => update('free', e.target.checked ? 'true' : '')}
            />
            {t('catalog.freeOnly')}
          </label>
          <select
            aria-label={t('catalog.sort')}
            value={sort}
            onChange={(e) => update('sort', e.target.value)}
          >
            <option value="new">{t('catalog.sortNew')}</option>
            <option value="popular">{t('catalog.sortPopular')}</option>
            <option value="rating">{t('catalog.sortRating')}</option>
          </select>
        </div>
      </div>
      {categories.error && (
        <ErrorBox error={categories.error} retry={() => void categories.refetch()} />
      )}
      <div className="results-heading" aria-live="polite">
        <span>
          {courses.data
            ? t('catalog.found', { n: courses.data.totalElements })
            : t('catalog.courses')}
          {q && ` · “${q}”`}
        </span>
        {filtered && (
          <button
            className="text-button"
            onClick={() => {
              setParams({});
              setQuery('');
            }}
          >
            {t('catalog.clearFilters')}
          </button>
        )}
      </div>
      {courses.isPending ? (
        <Loading />
      ) : courses.error ? (
        <ErrorBox error={courses.error} retry={() => void courses.refetch()} />
      ) : courses.data?.content.length ? (
        <>
          <div className="course-grid">
            {courses.data.content.map((course) => (
              <CourseCard key={course.id} course={course} />
            ))}
          </div>
          <Pagination
            page={page}
            pages={courses.data.totalPages}
            onChange={(p) => update('page', String(p))}
          />
        </>
      ) : (
        <Empty
          title={t('catalog.emptyTitle')}
          text={filtered ? t('catalog.emptyFiltered') : t('catalog.emptyText')}
        >
          {filtered && (
            <button
              className="button secondary"
              onClick={() => {
                setParams({});
                setQuery('');
              }}
            >
              {t('catalog.clearFilters')}
            </button>
          )}
        </Empty>
      )}
    </>
  );
}
