import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { api, body } from '../api';
import { useAuth } from '../auth';
import type { Category, Course } from '../types';
import { ErrorBox, Field, Loading, Modal, Submit, Success } from '../ui';
import { t } from '../i18n';

type Invitation = { course_id: string; title: string; instructor_name: string };
type Team = {
  ownerId: string;
  ownerName: string;
  canManage: boolean;
  members: { user_id: string; display_name: string; status: 'INVITED' | 'ACCEPTED' }[];
};
type Template = { id: string; name: string; builtIn: boolean };

export function CourseInvitations() {
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ['course-invitations'],
    queryFn: ({ signal }) => api<Invitation[]>('/courses/invitations', { signal }),
  });
  const reply = useMutation({
    mutationFn: ({ course, accept }: { course: string; accept: boolean }) =>
      api(`/courses/${course}/team/reply`, { method: 'POST', body: body({ accept }) }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['course-invitations'] });
      void client.invalidateQueries({ queryKey: ['own-courses'] });
    },
  });
  if (query.error) return <ErrorBox error={query.error} retry={() => void query.refetch()} />;
  if (!query.data?.length) return null;
  return (
    <section className="panel">
      <h2>{t('team.invitesTitle')}</h2>
      <p>{t('team.invitesText')}</p>
      {reply.error && <ErrorBox error={reply.error} />}
      {query.data.map((invitation) => (
        <div className="authoring-row" key={invitation.course_id}>
          <div>
            <strong>{invitation.title}</strong>
            <p>{t('team.invitedBy', { name: invitation.instructor_name })}</p>
          </div>
          <button
            className="button primary small"
            disabled={reply.isPending}
            onClick={() => reply.mutate({ course: invitation.course_id, accept: true })}
          >
            {t('team.accept')}
          </button>
          <button
            className="button secondary small"
            disabled={reply.isPending}
            onClick={() => reply.mutate({ course: invitation.course_id, accept: false })}
          >
            {t('team.decline')}
          </button>
        </div>
      ))}
    </section>
  );
}

export function CourseTeam({ courseId }: { courseId: string }) {
  const client = useQueryClient(),
    navigate = useNavigate();
  const { session } = useAuth();
  const query = useQuery({
    queryKey: ['course-team', courseId],
    queryFn: ({ signal }) => api<Team>(`/courses/${courseId}/team`, { signal }),
  });
  const [email, setEmail] = useState('');
  const invite = useMutation({
    mutationFn: () => api(`/courses/${courseId}/team`, { method: 'POST', body: body({ email }) }),
    onSuccess: () => {
      setEmail('');
      void query.refetch();
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => api(`/courses/${courseId}/team/${id}`, { method: 'DELETE' }),
    onSuccess: (_, id) => {
      void client.invalidateQueries({ queryKey: ['own-courses'] });
      if (id === session?.user.id) navigate('/instructor');
      else void query.refetch();
    },
  });
  if (query.isPending) return <Loading />;
  if (query.error) return <ErrorBox error={query.error} retry={() => void query.refetch()} />;
  const team = query.data!;
  return (
    <section className="panel">
      <h2>{t('team.title')}</h2>
      <p>
        <strong>{t('team.owner')}</strong> {team.ownerName}
      </p>
      <p>{t('team.explain')}</p>
      {invite.error && <ErrorBox error={invite.error} />}
      {remove.error && <ErrorBox error={remove.error} />}
      {invite.isSuccess && <Success>{t('team.invited')}</Success>}
      {team.canManage && (
        <form
          className="form-actions"
          onSubmit={(e) => {
            e.preventDefault();
            invite.mutate();
          }}
        >
          <Field label={t('team.emailLabel')} hint={t('team.emailHint')}>
            <input
              type="email"
              required
              maxLength={254}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </Field>
          <Submit busy={invite.isPending}>{t('team.invite')}</Submit>
        </form>
      )}
      {team.members.length === 0 && <p className="muted">{t('team.empty')}</p>}
      {team.members.map((m) => (
        <div className="authoring-row" key={m.user_id}>
          <span>
            {m.display_name} ·{' '}
            {m.status === 'ACCEPTED' ? t('team.coInstructor') : t('team.pending')}
          </span>
          {(team.canManage || m.user_id === session?.user.id) && (
            <button
              className="text-button danger"
              disabled={remove.isPending}
              onClick={() => {
                if (
                  window.confirm(
                    m.user_id === session?.user.id
                      ? t('team.confirmLeave')
                      : t('team.confirmRemove'),
                  )
                )
                  remove.mutate(m.user_id);
              }}
            >
              {m.user_id === session?.user.id ? t('team.leave') : t('team.remove')}
            </button>
          )}
        </div>
      ))}
    </section>
  );
}

export function TemplateLauncher() {
  const [open, setOpen] = useState(false),
    navigate = useNavigate();
  const query = useQuery({
    queryKey: ['course-templates'],
    queryFn: ({ signal }) => api<Template[]>('/courses/templates', { signal }),
    enabled: open,
  });
  const categories = useQuery({
    queryKey: ['categories'],
    queryFn: ({ signal }) => api<Category[]>('/courses/categories', { signal }),
    enabled: open,
  });
  const create = useMutation({
    mutationFn: (input: { template: string; title: string; categoryId: number }) =>
      api<Course>(`/courses/templates/${input.template}/create`, {
        method: 'POST',
        body: body({ title: input.title, categoryId: input.categoryId }),
      }),
    onSuccess: (course) => {
      navigate(`/instructor/${course.id}`);
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => api(`/courses/templates/${id}`, { method: 'DELETE' }),
    onSuccess: () => void query.refetch(),
  });
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    create.mutate({
      template: String(f.get('template')),
      title: String(f.get('title')),
      categoryId: Number(f.get('categoryId')),
    });
  }
  return (
    <>
      <button className="button secondary" onClick={() => setOpen(true)}>
        {t('template.create')}
      </button>
      {open && (
        <Modal title={t('template.create')} onClose={() => setOpen(false)}>
          <p>{t('template.explain')}</p>
          {query.error && <ErrorBox error={query.error} />}{' '}
          {categories.error && <ErrorBox error={categories.error} />}{' '}
          {create.error && <ErrorBox error={create.error} />}{' '}
          {remove.error && <ErrorBox error={remove.error} />}
          {query.isPending || categories.isPending ? (
            <Loading />
          ) : (
            query.data &&
            categories.data && (
              <form onSubmit={submit} className="workspace-fields">
                <Field label={t('template.field')}>
                  <select name="template" required>
                    {query.data.map((tpl) => (
                      <option key={tpl.id} value={tpl.id}>
                        {tpl.name}
                        {tpl.builtIn ? t('template.builtIn') : t('template.personal')}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label={t('template.title')}>
                  <input name="title" required minLength={10} maxLength={200} />
                </Field>
                <Field label={t('template.category')}>
                  <select name="categoryId" required>
                    {categories.data.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Submit busy={create.isPending}>{t('template.submit')}</Submit>
              </form>
            )
          )}
          {!!query.data?.some((tpl) => !tpl.builtIn) && (
            <div>
              <h3>{t('template.mine')}</h3>
              {query.data
                .filter((tpl) => !tpl.builtIn)
                .map((tpl) => (
                  <div className="authoring-row" key={tpl.id}>
                    <span>{tpl.name}</span>
                    <button
                      className="text-button danger"
                      disabled={remove.isPending}
                      onClick={() => {
                        if (window.confirm(t('template.confirmDelete'))) remove.mutate(tpl.id);
                      }}
                    >
                      {t('template.delete')}
                    </button>
                  </div>
                ))}
            </div>
          )}
        </Modal>
      )}
    </>
  );
}
