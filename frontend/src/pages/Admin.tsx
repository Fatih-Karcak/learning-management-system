import { useAuth } from '../auth';
import { useState } from 'react';
import { NavLink, Link, Navigate } from 'react-router-dom';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, body, date } from '../api';
import type { Category, Course, Page, User } from '../types';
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
  Success,
  useDebounced,
} from '../ui';
import { CourseStudents } from './LearningFeatures';
import { adminLinksFor } from '../routeMeta';
import CourseWorkspace from './Workspace';
import { t } from '../i18n';

export function AdminNavigation() {
  const scope = useAuth().session?.user.adminScope || 'FULL';
  const links = adminLinksFor(scope);
  if (links.length < 2) return null;
  return (
    <nav className="feature-tabs admin-tabs" aria-label={t('admin.navLabel')}>
      {links.map(({ to, label }) => (
        <NavLink end={to === '/admin'} key={to} to={to} className="button secondary small">
          {label}
        </NavLink>
      ))}
    </nav>
  );
}
export function AdminDashboard() {
  const scope = useAuth().session?.user.adminScope || 'FULL';
  return scope === 'FULL' ? (
    <FullAdminDashboard />
  ) : (
    <Navigate to={scope === 'MODERATION' ? '/admin/courses' : '/admin/support'} replace />
  );
}
function FullAdminDashboard() {
  const data = useQuery({
    queryKey: ['admin-summary'],
    queryFn: async () => {
      const [users, courses, enrollments] = await Promise.all([
        api<Record<string, number>>('/users/admin/summary'),
        api<Record<string, number>>('/courses/admin/summary'),
        api<Record<string, number>>('/enrollments/admin/summary'),
      ]);
      return { users, courses, enrollments };
    },
  });
  return (
    <>
      <PageTitle
        eyebrow={t('admin.eyebrow')}
        title={t('admin.title')}
        description={t('admin.description')}
      />
      <AdminNavigation />
      {data.isPending ? (
        <Loading />
      ) : data.error ? (
        <ErrorBox error={data.error} retry={() => void data.refetch()} />
      ) : (
        <>
          <div className="stats-grid">
            {[
              [t('admin.statUsers'), data.data!.users.total],
              [t('admin.statInstructors'), data.data!.users.instructors],
              [t('admin.statPending'), data.data!.courses.pending],
              [t('admin.statPublished'), data.data!.courses.published],
              [t('admin.statActive'), data.data!.enrollments.active],
              [t('admin.statCompleted'), data.data!.enrollments.completed],
            ].map(([label, value]) => (
              <article className="panel" key={label}>
                <span className="muted">{label}</span>
                <h2>{value}</h2>
              </article>
            ))}
          </div>
          <section className="panel">
            <h2>{t('admin.flowTitle')}</h2>
            <p>{t('admin.flowText')}</p>
            <Link className="button primary" to="/admin/courses?status=PENDING_REVIEW">
              {t('admin.reviewCourses')}
            </Link>
          </section>
        </>
      )}
    </>
  );
}
export function AdminCourses() {
  const client = useQueryClient();
  const [page, setPage] = useState(0);
  const [status, setStatus] = useState('PENDING_REVIEW');
  const [query, setQuery] = useState('');
  const term = useDebounced(query.trim());
  const [selected, setSelected] = useState<{ course: Course; action: string }>();
  const courses = useQuery({
    queryKey: ['admin-courses', status, term, page],
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) =>
      api<Page<Course>>(
        `/courses/admin?query=${encodeURIComponent(term)}&page=${page}&size=12${status ? `&status=${status}` : ''}`,
        { signal },
      ),
  });
  const decision = useMutation({
    mutationFn: (reason: string) =>
      api(`/courses/admin/${selected!.course.id}/decision`, {
        method: 'POST',
        body: body({ action: selected!.action, reason }),
      }),
    onSuccess: () => {
      setSelected(undefined);
      void client.invalidateQueries({ queryKey: ['admin-courses'] });
      void client.invalidateQueries({ queryKey: ['admin-summary'] });
      void client.invalidateQueries({ queryKey: ['courses'] });
    },
  });
  return (
    <>
      <PageTitle eyebrow={t('admin.area')} title={t('admin.coursesTitle')} />
      <AdminNavigation />
      <WorkspaceQueue />
      <div className="form-grid">
        <Field label={t('admin.filterStatus')}>
          <select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(0);
            }}
          >
            <option value="">{t('admin.allStatuses')}</option>
            {['PENDING_REVIEW', 'PUBLISHED', 'DRAFT', 'ARCHIVED'].map((s) => (
              <option key={s} value={s}>
                {
                  {
                    PENDING_REVIEW: t('admin.stPending'),
                    PUBLISHED: t('admin.stPublished'),
                    DRAFT: t('admin.stDraft'),
                    ARCHIVED: t('admin.stArchived'),
                  }[s]
                }
              </option>
            ))}
          </select>
        </Field>
        <Field label={t('admin.searchCourses')}>
          <input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(0);
            }}
          />
        </Field>
      </div>
      {courses.isPending ? (
        <Loading />
      ) : courses.error ? (
        <ErrorBox error={courses.error} />
      ) : courses.data?.content.length ? (
        <>
          {courses.data.content.map((c) => (
            <article className="panel" key={c.id}>
              <Badge value={c.status} />
              <h2>
                <Link to={`/courses/${c.id}`}>{c.title}</Link>
              </h2>
              <p>
                {c.instructorName} · {c.categoryName}
              </p>
              <p>{c.shortDescription}</p>
              {c.reviewFeedback && <p className="notice">{c.reviewFeedback}</p>}
              <div className="form-actions">
                <Link className="button secondary" to={`/courses/${c.id}`}>
                  {t('admin.inspectContent')}
                </Link>
                {c.status === 'PENDING_REVIEW' && (
                  <>
                    <button
                      className="button primary"
                      onClick={() => {
                        decision.reset();
                        setSelected({ course: c, action: 'APPROVE' });
                      }}
                    >
                      {t('admin.approve')}
                    </button>
                    <button
                      className="button secondary"
                      onClick={() => {
                        decision.reset();
                        setSelected({ course: c, action: 'REJECT' });
                      }}
                    >
                      {t('admin.requestChanges')}
                    </button>
                  </>
                )}
                {c.status !== 'ARCHIVED' && (
                  <button
                    className="text-button danger"
                    onClick={() => {
                      decision.reset();
                      setSelected({ course: c, action: 'ARCHIVE' });
                    }}
                  >
                    {t('admin.archive')}
                  </button>
                )}
              </div>
            </article>
          ))}
          <Pagination page={page} pages={courses.data.totalPages} onChange={setPage} />
        </>
      ) : (
        <Empty title={t('admin.emptyCourses')} text={t('admin.emptyCoursesText')} />
      )}
      {selected && (
        <Modal
          title={
            selected.action === 'APPROVE'
              ? t('admin.approveTitle')
              : selected.action === 'REJECT'
                ? t('admin.requestChanges')
                : t('admin.archiveTitle')
          }
          onClose={() => setSelected(undefined)}
        >
          <p>{selected.course.title}</p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              decision.mutate(String(new FormData(e.currentTarget).get('reason') || ''));
            }}
          >
            <Field label={t('admin.decisionReason')}>
              <textarea name="reason" required={selected.action !== 'APPROVE'} maxLength={2000} />
            </Field>
            {decision.error && <ErrorBox error={decision.error} />}
            <Submit busy={decision.isPending}>{t('admin.saveDecision')}</Submit>
          </form>
        </Modal>
      )}
    </>
  );
}
export function AdminCategories() {
  const client = useQueryClient();
  const [editing, setEditing] = useState<Category>();
  const categories = useQuery({
    queryKey: ['categories'],
    queryFn: ({ signal }) => api<Category[]>('/courses/categories', { signal }),
  });
  const save = useMutation({
    mutationFn: (data: unknown) =>
      api(`/courses/admin/categories${editing ? `/${editing.id}` : ''}`, {
        method: editing ? 'PUT' : 'POST',
        body: body(data),
      }),
    onSuccess: () => {
      setEditing(undefined);
      void client.invalidateQueries({ queryKey: ['categories'] });
    },
  });
  const remove = useMutation({
    mutationFn: (id: number) => api(`/courses/admin/categories/${id}`, { method: 'DELETE' }),
    onSuccess: () => void client.invalidateQueries({ queryKey: ['categories'] }),
  });
  return (
    <>
      <PageTitle eyebrow={t('admin.area')} title={t('admin.categoriesTitle')} />
      <AdminNavigation />
      <section className="panel">
        <h2>{editing ? t('admin.editCategory') : t('admin.addCategory')}</h2>
        <form
          key={editing?.id || String(save.isSuccess)}
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate(Object.fromEntries(new FormData(e.currentTarget)));
          }}
        >
          <Field label={t('admin.categoryName')}>
            <input name="name" required maxLength={100} defaultValue={editing?.name} />
          </Field>
          <Field label={t('admin.categoryDescription')}>
            <textarea name="description" maxLength={5000} defaultValue={editing?.description} />
          </Field>
          {save.error && <ErrorBox error={save.error} />}
          <Submit busy={save.isPending}>{t('admin.saveCategory')}</Submit>
          {editing && (
            <button type="button" className="text-button" onClick={() => setEditing(undefined)}>
              {t('admin.cancel')}
            </button>
          )}
        </form>
      </section>
      {remove.error && <ErrorBox error={remove.error} />}{' '}
      {categories.isPending ? (
        <Loading />
      ) : categories.error ? (
        <ErrorBox error={categories.error} />
      ) : (
        categories.data?.map((c) => (
          <article className="panel" key={c.id}>
            <h3>{c.name}</h3>
            <p>{c.description}</p>
            <div className="form-actions">
              <button
                className="text-button"
                onClick={() => {
                  setEditing(c);
                  save.reset();
                }}
              >
                {t('admin.editCategory')}
              </button>
              <button
                className="text-button danger"
                disabled={remove.isPending}
                onClick={() => {
                  if (window.confirm(t('admin.confirmDeleteCategory'))) remove.mutate(c.id);
                }}
              >
                {t('admin.deleteCategory')}
              </button>
            </div>
          </article>
        ))
      )}
    </>
  );
}
export function AdminEnrollments() {
  const [courseId, setCourseId] = useState('');
  const [search, setSearch] = useState('');
  const client = useQueryClient();
  const courses = useQuery({
    queryKey: ['admin-course-options'],
    queryFn: ({ signal }) => api<Page<Course>>('/courses/admin?size=100', { signal }),
  });
  const studentTerm = useDebounced(search.trim());
  const users = useQuery({
    queryKey: ['admin-student-options', studentTerm],
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) =>
      api<Page<User>>(`/users/search?query=${encodeURIComponent(studentTerm)}&size=20`, { signal }),
  });
  const grant = useMutation({
    mutationFn: (data: unknown) =>
      api('/enrollments/admin/grant', { method: 'POST', body: body(data) }),
    onSuccess: () => void client.invalidateQueries({ queryKey: ['course-students', courseId] }),
  });
  return (
    <>
      <PageTitle
        eyebrow={t('admin.area')}
        title={t('admin.enrollTitle')}
        description={t('admin.enrollDescription')}
      />
      <AdminNavigation />
      <section className="panel">
        <Field label={t('admin.enrollCourse')}>
          <select value={courseId} onChange={(e) => setCourseId(e.target.value)}>
            <option value="">{t('admin.selectCourse')}</option>
            {courses.data?.content.map((c) => (
              <option value={c.id} key={c.id}>
                {c.title} · {c.status}
              </option>
            ))}
          </select>
        </Field>
        {courses.error && <ErrorBox error={courses.error} />}
      </section>
      {courseId && (
        <>
          <section className="panel">
            <h2>{t('admin.addStudent')}</h2>
            <Field label={t('admin.searchStudents')}>
              <input value={search} onChange={(e) => setSearch(e.target.value)} />
            </Field>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                grant.mutate({ ...Object.fromEntries(new FormData(e.currentTarget)), courseId });
              }}
            >
              <Field label={t('admin.studentToEnroll')}>
                <select name="studentId" required>
                  <option value="">{t('admin.selectStudent')}</option>
                  {users.data?.content.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.firstName} {u.lastName} · {u.email}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={t('admin.enrollReason')}>
                <textarea name="reason" required maxLength={1000} />
              </Field>
              {users.error && <ErrorBox error={users.error} />}{' '}
              {grant.error && <ErrorBox error={grant.error} />}{' '}
              {grant.isSuccess && <Success>{t('admin.enrolled')}</Success>}
              <Submit busy={grant.isPending}>{t('admin.enrollSubmit')}</Submit>
            </form>
          </section>
          <CourseStudents key={courseId} courseId={courseId} />
        </>
      )}
    </>
  );
}
export function AdminAudit() {
  const [page, setPage] = useState(0);
  const audit = useQuery({
    queryKey: ['admin-audit', page],
    queryFn: ({ signal }) =>
      api<
        {
          id: string;
          actor_id: string;
          target_id: string;
          action: string;
          reason: string;
          created_at: string;
        }[]
      >(`/users/admin/audit?page=${page}`, { signal }),
  });
  return (
    <>
      <PageTitle eyebrow={t('admin.area')} title={t('admin.auditTitle')} />
      <AdminNavigation />
      {audit.isPending ? (
        <Loading />
      ) : audit.error ? (
        <ErrorBox error={audit.error} />
      ) : (
        <>
          <div className="table-scroll panel">
            <table>
              <thead>
                <tr>
                  <th>{t('admin.colDate')}</th>
                  <th>{t('admin.colAction')}</th>
                  <th>{t('admin.colReason')}</th>
                  <th>{t('admin.colActor')}</th>
                </tr>
              </thead>
              <tbody>
                {audit.data?.map((a) => (
                  <tr key={a.id}>
                    <td>{date(a.created_at)}</td>
                    <td>{a.action}</td>
                    <td>{a.reason}</td>
                    <td>
                      <small>
                        {a.actor_id}
                        <br />
                        {a.target_id}
                      </small>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="form-actions">
            <button
              className="button secondary"
              disabled={page === 0}
              onClick={() => setPage(page - 1)}
            >
              {t('admin.previous')}
            </button>
            <button
              className="button secondary"
              disabled={(audit.data?.length || 0) < 25}
              onClick={() => setPage(page + 1)}
            >
              {t('admin.next')}
            </button>
          </div>
        </>
      )}
    </>
  );
}

function WorkspaceQueue() {
  const [selected, setSelected] = useState<string>();
  const q = useQuery({
    queryKey: ['workspace-queue'],
    queryFn: ({ signal }) =>
      api<{ course_id: string; title: string; instructor_name: string; revision: number }[]>(
        '/courses/admin/workspaces',
        { signal },
      ),
  });
  return (
    <section className="panel">
      <h2>{t('admin.drafts')}</h2>
      {q.isPending ? (
        <Loading />
      ) : q.error ? (
        <ErrorBox error={q.error} />
      ) : q.data?.length ? (
        q.data.map((w) => (
          <article className="lesson-row" key={w.course_id}>
            <span>
              {w.title} · {w.instructor_name} · Taslak {w.revision}
            </span>
            <button className="button secondary" onClick={() => setSelected(w.course_id)}>
              {t('admin.inspectDraft')}
            </button>
          </article>
        ))
      ) : (
        <p>{t('admin.noDrafts')}</p>
      )}
      {selected && (
        <Modal title={t('admin.draftReview')} onClose={() => setSelected(undefined)}>
          <CourseWorkspace courseId={selected} review />
        </Modal>
      )}
    </section>
  );
}
