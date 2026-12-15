import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Bell, CheckCheck, Mail } from 'lucide-react';
import { api, dateTime, relativeTime } from '../api';
import { t, type MessageKey } from '../i18n';
import type { InboxNotice, InboxPage, Notification, Page } from '../types';
import { Badge, Empty, ErrorBox, Loading, PageTitle, Pagination } from '../ui';

const categories = ['ALL', 'ASSESSMENTS', 'COURSES', 'DISCUSSIONS', 'OTHER'] as const;
type Category = (typeof categories)[number];

/** Known notice kinds get a title in the reader's language; others keep the stored subject. */
const kindTitles: Record<string, MessageKey> = {
  ASSIGNMENT_GRADED: 'inbox.kind.ASSIGNMENT_GRADED',
  ASSIGNMENT_SUBMITTED: 'inbox.kind.ASSIGNMENT_SUBMITTED',
  COURSE_PUBLISHED: 'inbox.kind.COURSE_PUBLISHED',
  QUESTION_REPLY: 'inbox.kind.QUESTION_REPLY',
};
export function noticeTitle(n: Pick<InboxNotice, 'kind' | 'subject'>) {
  const key = kindTitles[n.kind];
  return key ? t(key) : n.subject;
}
const safePath = (path?: string | null) =>
  path && path.startsWith('/') && !path.startsWith('//') ? path : undefined;

export default function Notifications() {
  const client = useQueryClient();
  const navigate = useNavigate();
  const [page, setPage] = useState(0);
  const [category, setCategory] = useState<Category>('ALL');
  const [unreadOnly, setUnreadOnly] = useState(false);
  const inbox = useQuery({
    queryKey: ['inbox', 'list', page, category, unreadOnly],
    queryFn: ({ signal }) =>
      api<InboxPage>(
        `/notifications/inbox?page=${page}&size=15&category=${category}&unread=${unreadOnly}`,
        { signal },
      ),
    placeholderData: (previous) => previous,
    refetchInterval: 60_000,
  });
  const refresh = () => void client.invalidateQueries({ queryKey: ['inbox'] });
  const read = useMutation({
    mutationFn: (id: string) => api(`/notifications/inbox/${id}/read`, { method: 'PUT' }),
    onSuccess: refresh,
  });
  const readAll = useMutation({
    mutationFn: () => api('/notifications/inbox/read-all', { method: 'PUT' }),
    onSuccess: refresh,
  });
  const open = (n: InboxNotice) => {
    if (!n.read_at) read.mutate(n.id);
    const path = safePath(n.path);
    if (path) navigate(path);
  };
  const unread = inbox.data?.unread ?? 0;
  return (
    <>
      <PageTitle
        title={t('route.notifications')}
        description={unread ? t('inbox.unreadSummary', { n: unread }) : t('inbox.allRead')}
      >
        <button
          className="button secondary"
          disabled={!unread || readAll.isPending}
          onClick={() => readAll.mutate()}
        >
          <CheckCheck size={17} /> {t('inbox.markAllRead')}
        </button>
      </PageTitle>
      <div className="filter-row">
        <div className="feature-tabs" role="group" aria-label={t('inbox.categoryFilter')}>
          {categories.map((key) => (
            <button
              key={key}
              className={`button ${category === key ? 'primary' : 'secondary'}`}
              aria-pressed={category === key}
              onClick={() => {
                setCategory(key);
                setPage(0);
              }}
            >
              {t(`inbox.category.${key}`)}
            </button>
          ))}
        </div>
        <label className="checkbox-field">
          <input
            type="checkbox"
            checked={unreadOnly}
            onChange={(e) => {
              setUnreadOnly(e.target.checked);
              setPage(0);
            }}
          />
          {t('inbox.unreadOnly')}
        </label>
      </div>
      {(read.error || readAll.error) && <ErrorBox error={read.error || readAll.error} />}
      {inbox.isPending ? (
        <Loading />
      ) : inbox.error ? (
        <ErrorBox error={inbox.error} retry={() => void inbox.refetch()} />
      ) : inbox.data.content.length ? (
        <>
          <ul className="panel plain-list inbox-list" aria-label={t('inbox.listLabel')}>
            {inbox.data.content.map((n) => (
              <li key={n.id} className={`inbox-item ${n.read_at ? '' : 'unread'}`}>
                <span className="unread-dot" aria-hidden="true" />
                <div>
                  <h3>
                    {!n.read_at && <span className="sr-only">{t('inbox.unreadMark')} </span>}
                    {noticeTitle(n)}
                  </h3>
                  {n.message && <p className="pre-wrap">{n.message}</p>}
                  <small title={dateTime(n.created_at)}>
                    {t(`inbox.category.${categoryOf(n.kind)}`)} · {relativeTime(n.created_at)}
                  </small>
                </div>
                <div className="inbox-actions">
                  {safePath(n.path) && (
                    <button className="button secondary small" onClick={() => open(n)}>
                      {t('inbox.open')}
                    </button>
                  )}
                  {!n.read_at && (
                    <button
                      className="text-button"
                      disabled={read.isPending}
                      onClick={() => read.mutate(n.id)}
                    >
                      {t('inbox.markRead')}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
          <Pagination page={page} pages={inbox.data.totalPages} onChange={setPage} />
        </>
      ) : (
        <Empty
          title={t(
            unreadOnly || category !== 'ALL' ? 'inbox.emptyFilteredTitle' : 'inbox.emptyTitle',
          )}
          text={t(unreadOnly || category !== 'ALL' ? 'inbox.emptyFilteredText' : 'inbox.emptyText')}
        />
      )}
      <EmailHistory />
    </>
  );
}

function categoryOf(kind: string): Category {
  if (kind === 'ASSIGNMENT_GRADED' || kind === 'ASSIGNMENT_SUBMITTED') return 'ASSESSMENTS';
  if (kind === 'ANNOUNCEMENT' || kind === 'COURSE_PUBLISHED') return 'COURSES';
  if (kind === 'QUESTION_REPLY') return 'DISCUSSIONS';
  return 'OTHER';
}

/** Delivery log of e-mails; loaded only when opened. */
function EmailHistory() {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(0);
  const items = useQuery({
    queryKey: ['notifications', 'email', page],
    queryFn: ({ signal }) =>
      api<Page<Notification>>(`/notifications/my?page=${page}&size=12&sort=createdAt,desc`, {
        signal,
      }),
    enabled: open,
  });
  return (
    <details className="panel" onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}>
      <summary>
        <Mail size={16} /> {t('inbox.emailHistory')}
      </summary>
      <p className="muted">{t('inbox.emailHistoryHelp')}</p>
      {!open ? null : items.isPending ? (
        <Loading />
      ) : items.error ? (
        <ErrorBox error={items.error} retry={() => void items.refetch()} />
      ) : items.data.content.length ? (
        <>
          <div className="notification-list">
            {items.data.content.map((n) => (
              <article className="notification" key={n.id}>
                <span className="stat-icon">
                  <Bell size={20} />
                </span>
                <div>
                  <h3>{n.subject}</h3>
                  <p>{dateTime(n.createdAt)}</p>
                </div>
                <Badge value={n.status} />
              </article>
            ))}
          </div>
          <Pagination page={page} pages={items.data.totalPages} onChange={setPage} />
        </>
      ) : (
        <p className="empty-inline">{t('inbox.emailHistoryEmpty')}</p>
      )}
    </details>
  );
}
