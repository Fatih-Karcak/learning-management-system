import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { CreditCard, ExternalLink, Mail, Search, Shield, UserRound } from 'lucide-react';
import { api, body, date, money, roleLabels, safeUrl } from '../api';
import { useAuth } from '../auth';
import { AdminNavigation } from './Admin';
import type { Page, Payment, Refund, User } from '../types';
import {
  Avatar,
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
} from '../ui';
import { t } from '../i18n';

export function Profile() {
  const { session, updateUser, signOut } = useAuth();
  const [error, setError] = useState<unknown>();
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [deactivating, setDeactivating] = useState(false);
  const user = session!.user;
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setSaved(false);
    const data: Record<string, FormDataEntryValue> = Object.fromEntries(
      new FormData(e.currentTarget),
    );
    if (!data.newPassword) {
      delete data.newPassword;
      delete data.currentPassword;
    } else if (!data.currentPassword) {
      setError(new Error(t('account.currentPasswordRequired')));
      setBusy(false);
      return;
    }
    try {
      const result = await api<User>('/users/me', { method: 'PUT', body: body(data) });
      if (data.newPassword) {
        // The server ends every session after a password change, this one included.
        signOut(t('auth.notice.passwordChanged'));
        return;
      }
      updateUser(result);
      setSaved(true);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }
  async function deactivate() {
    if (!window.confirm(t('account.confirmDeactivate'))) return;
    setDeactivating(true);
    setError(null);
    try {
      await api('/users/me', { method: 'DELETE' });
      signOut(t('auth.notice.deactivated'));
    } catch (e) {
      setError(e);
    } finally {
      setDeactivating(false);
    }
  }
  return (
    <>
      <PageTitle
        eyebrow={t('account.eyebrow')}
        title={t('account.title')}
        description={t('account.description')}
      />
      <div className="profile-layout">
        <aside className="panel profile-summary">
          <Avatar name={`${user.firstName} ${user.lastName}`} src={user.avatarUrl} large />
          <h2>
            {user.firstName} {user.lastName}
          </h2>
          <p>{user.email}</p>
          <Badge value={user.status} />
          <p>
            {roleLabels[user.role]} · {date(user.createdAt)}
          </p>
          <div className="notice">
            <Mail size={18} />
            {user.emailVerified ? t('account.verified') : t('account.verifyHint')}
          </div>
        </aside>
        <div>
          <form className="panel" onSubmit={submit}>
            <h2>{t('account.profileTitle')}</h2>
            <div className="form-grid">
              <Field label={t('account.firstName')}>
                <input
                  name="firstName"
                  required
                  maxLength={100}
                  defaultValue={user.firstName}
                  autoComplete="given-name"
                />
              </Field>
              <Field label={t('account.lastName')}>
                <input
                  name="lastName"
                  required
                  maxLength={100}
                  defaultValue={user.lastName}
                  autoComplete="family-name"
                />
              </Field>
            </div>
            <Field label={t('account.phone')}>
              <input
                name="phoneNumber"
                type="tel"
                maxLength={20}
                pattern="\+?[0-9 \(\)\-]{7,20}"
                title={t('account.phonePattern')}
                defaultValue={user.phoneNumber}
                autoComplete="tel"
              />
            </Field>
            <Field label={t('account.bio')}>
              <textarea name="bio" rows={4} maxLength={2000} defaultValue={user.bio} />
            </Field>
            <Field label={t('account.avatar')}>
              <input
                name="avatarUrl"
                type="url"
                maxLength={500}
                defaultValue={user.avatarUrl}
                placeholder="https://…"
              />
            </Field>
            <hr />
            <h3>{t('account.passwordTitle')}</h3>
            <p className="muted">{t('account.passwordHint')}</p>
            <div className="form-grid">
              <Field label={t('account.currentPassword')}>
                <input name="currentPassword" type="password" autoComplete="current-password" />
              </Field>
              <Field label={t('account.newPassword')} hint={t('account.newPasswordHint')}>
                <input
                  name="newPassword"
                  type="password"
                  minLength={12}
                  maxLength={72}
                  autoComplete="new-password"
                />
              </Field>
            </div>
            {!!error && <ErrorBox error={error} />}{' '}
            {saved && <Success>{t('account.saved')}</Success>}
            <Submit busy={busy}>{t('account.save')}</Submit>
          </form>
          <section className="panel danger-zone">
            <h3>{t('account.deactivateTitle')}</h3>
            <p>{t('account.deactivateText')}</p>
            <button
              className="button danger-button"
              disabled={deactivating}
              onClick={() => void deactivate()}
            >
              {t('account.deactivate')}
            </button>
          </section>
        </div>
      </div>
    </>
  );
}
export function Payments() {
  const [page, setPage] = useState(0);
  const [refundPayment, setRefundPayment] = useState<Payment>();
  const [selected, setSelected] = useState<string>();
  const payments = useQuery({
    queryKey: ['payments', page],
    queryFn: ({ signal }) =>
      api<Page<Payment>>(`/payments/my?page=${page}&size=10&sort=createdAt,desc`, { signal }),
  });
  const details = useQuery({
    queryKey: ['payment', selected],
    queryFn: ({ signal }) => api<Payment>(`/payments/${selected}`, { signal }),
    enabled: !!selected,
  });
  return (
    <>
      <PageTitle
        eyebrow={t('payments.eyebrow')}
        title={t('payments.title')}
        description={t('payments.description')}
      />
      {payments.isPending ? (
        <Loading />
      ) : payments.error ? (
        <ErrorBox error={payments.error} retry={() => void payments.refetch()} />
      ) : payments.data?.content.length ? (
        <>
          <div className="panel table-panel">
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>{t('payments.colCourse')}</th>
                    <th>{t('payments.colDate')}</th>
                    <th>{t('payments.colAmount')}</th>
                    <th>{t('payments.colStatus')}</th>
                    <th>{t('payments.colActions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {payments.data.content.map((p) => (
                    <tr key={p.id}>
                      <td>
                        <button className="text-button" onClick={() => setSelected(p.id)}>
                          {p.courseTitle}
                        </button>
                        <small className="table-sub">{p.id.slice(0, 8).toUpperCase()}</small>
                      </td>
                      <td>{date(p.createdAt)}</td>
                      <td>
                        <strong>{money(p.amount, p.currency)}</strong>
                      </td>
                      <td>
                        <Badge value={p.status} />
                      </td>
                      <td>
                        <div className="form-actions">
                          {safeUrl(p.receiptUrl) && (
                            <a
                              className="text-button"
                              href={safeUrl(p.receiptUrl)}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              {t('payments.receipt')} <ExternalLink size={14} />
                            </a>
                          )}
                          {p.status === 'COMPLETED' && (
                            <button className="text-button" onClick={() => setRefundPayment(p)}>
                              {t('payments.requestRefund')}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <Pagination page={page} pages={payments.data.totalPages} onChange={setPage} />
        </>
      ) : (
        <Empty title={t('payments.empty')} text={t('payments.emptyText')}>
          <Link to="/catalog" className="button primary">
            <CreditCard size={17} /> {t('payments.explore')}
          </Link>
        </Empty>
      )}
      {refundPayment && (
        <Modal title={t('payments.refundTitle')} onClose={() => setRefundPayment(undefined)}>
          <RefundForm payment={refundPayment} />
        </Modal>
      )}
      {selected && (
        <Modal title={t('payments.detailTitle')} onClose={() => setSelected(undefined)}>
          {details.isPending ? (
            <Loading />
          ) : details.error ? (
            <ErrorBox error={details.error} />
          ) : (
            details.data && (
              <>
                <h3>{details.data.courseTitle}</h3>
                <p className="amount">{money(details.data.amount, details.data.currency)}</p>
                <Badge value={details.data.status} />
                <p>{date(details.data.createdAt)}</p>
                <Link className="button secondary" to={`/courses/${details.data.courseId}`}>
                  {t('payments.viewCourse')}
                </Link>
              </>
            )
          )}
        </Modal>
      )}
    </>
  );
}
function RefundForm({ payment }: { payment: Payment }) {
  const client = useQueryClient();
  const refund = useMutation({
    mutationFn: (reason: string) =>
      api<Refund>('/payments/refund', {
        method: 'POST',
        body: body({ paymentId: payment.id, reason }),
      }),
    onSuccess: () => void client.invalidateQueries({ queryKey: ['payments'] }),
  });
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    refund.mutate(String(new FormData(e.currentTarget).get('reason')).trim());
  }
  return refund.isSuccess ? (
    <>
      <Success>{t('payments.refundReceived')}</Success>
      <Badge value={refund.data.status} />
      <p>{money(refund.data.amount, payment.currency)}</p>
      <p>{t('payments.refundFollow')}</p>
    </>
  ) : (
    <form onSubmit={submit}>
      <h3>{payment.courseTitle}</h3>
      <p>{t('payments.refundAmount', { amount: money(payment.amount, payment.currency) })}</p>
      <Field label={t('payments.refundReason')}>
        <textarea name="reason" required minLength={3} rows={4} />
      </Field>
      <p className="muted">{t('payments.refundPolicy')}</p>
      {refund.error && <ErrorBox error={refund.error} />}
      <Submit busy={refund.isPending}>{t('payments.refundSubmit')}</Submit>
    </form>
  );
}
export function AdminUsers() {
  const { session } = useAuth();
  const client = useQueryClient();
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<string>();
  const users = useQuery({
    queryKey: ['users', search, page],
    queryFn: ({ signal }) =>
      api<Page<User>>(`/users/search?query=${encodeURIComponent(search)}&page=${page}&size=12`, {
        signal,
      }),
  });
  const details = useQuery({
    queryKey: ['user', selected],
    queryFn: ({ signal }) => api<User>(`/users/${selected}`, { signal }),
    enabled: !!selected,
  });
  const update = useMutation({
    mutationFn: async (data: unknown) => {
      const input = data as { role: string; scope?: string; reason: string };
      const { scope, ...account } = input;
      await api(`/users/admin/${selected}`, { method: 'PUT', body: body(account) });
      if (input.role === 'ADMIN' && input.scope)
        await api(`/users/admin/${selected}/scope`, {
          method: 'PUT',
          body: body({ scope: input.scope, reason: input.reason }),
        });
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['users'] });
      void client.invalidateQueries({ queryKey: ['user', selected] });
      void client.invalidateQueries({ queryKey: ['admin-summary'] });
    },
  });
  return (
    <>
      <PageTitle
        eyebrow={t('users.eyebrow')}
        title={t('users.title')}
        description={t('users.description')}
      />
      <AdminNavigation />
      <form
        className="search-form admin-search"
        onSubmit={(e) => {
          e.preventDefault();
          setSearch(query);
          setPage(0);
        }}
      >
        <Search size={19} />
        <input
          aria-label={t('users.searchLabel')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('users.searchPlaceholder')}
        />
        <button className="button primary small">{t('users.search')}</button>
      </form>
      {users.isPending ? (
        <Loading />
      ) : users.error ? (
        <ErrorBox error={users.error} />
      ) : users.data?.content.length ? (
        <>
          <div className="panel table-panel">
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>{t('users.colUser')}</th>
                    <th>{t('users.colRole')}</th>
                    <th>{t('payments.colStatus')}</th>
                    <th>{t('users.colJoined')}</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {users.data.content.map((u) => (
                    <tr key={u.id}>
                      <td>
                        <strong>
                          {u.firstName} {u.lastName}
                        </strong>
                        <small className="table-sub">{u.email}</small>
                      </td>
                      <td>{roleLabels[u.role]}</td>
                      <td>
                        <Badge value={u.status} />
                      </td>
                      <td>{date(u.createdAt)}</td>
                      <td>
                        <button className="text-button" onClick={() => setSelected(u.id)}>
                          {t('users.inspect')}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <Pagination page={page} pages={users.data.totalPages} onChange={setPage} />
        </>
      ) : (
        <Empty title={t('users.empty')} text={t('users.emptyText')} />
      )}
      {selected && (
        <Modal title={t('users.detailTitle')} onClose={() => setSelected(undefined)}>
          {details.isPending ? (
            <Loading />
          ) : details.error ? (
            <ErrorBox error={details.error} />
          ) : (
            details.data && (
              <div className="user-details">
                <UserRound size={38} />
                <h3>
                  {details.data.firstName} {details.data.lastName}
                </h3>
                <p>{details.data.email}</p>
                <Badge value={details.data.status} />
                <p>{details.data.bio || t('users.noBio')}</p>
                <p>{details.data.phoneNumber}</p>
                <p>
                  <Shield size={16} />{' '}
                  {details.data.emailVerified
                    ? t('users.emailVerified')
                    : t('users.emailNotVerified')}
                </p>
                {selected !== session?.user.id && (
                  <form
                    key={`${selected}-${details.data.role}-${details.data.status}`}
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (window.confirm(t('users.confirmUpdate')))
                        update.mutate(Object.fromEntries(new FormData(e.currentTarget)));
                    }}
                  >
                    <Field label={t('users.roleField')}>
                      <select name="role" defaultValue={details.data.role}>
                        <option value="STUDENT">{t('users.roleStudent')}</option>
                        <option value="INSTRUCTOR">{t('users.roleInstructor')}</option>
                        <option value="ADMIN">{t('users.roleAdmin')}</option>
                      </select>
                    </Field>
                    <Field label={t('users.scopeField')}>
                      <select name="scope" defaultValue={details.data.adminScope || 'FULL'}>
                        <option value="FULL">{t('users.scopeFull')}</option>
                        <option value="MODERATION">{t('users.scopeModeration')}</option>
                        <option value="SUPPORT">{t('users.scopeSupport')}</option>
                      </select>
                    </Field>
                    <Field label={t('users.statusField')}>
                      <select name="status" defaultValue={details.data.status}>
                        <option value="ACTIVE">{t('users.statusActive')}</option>
                        <option value="INACTIVE">{t('users.statusInactive')}</option>
                        <option value="BANNED">{t('users.statusBanned')}</option>
                        <option value="PENDING_VERIFICATION">{t('users.statusPending')}</option>
                      </select>
                    </Field>
                    <Field label={t('users.reason')}>
                      <textarea name="reason" minLength={3} maxLength={1000} required />
                    </Field>
                    {update.error && <ErrorBox error={update.error} />}{' '}
                    {update.isSuccess && <Success>{t('users.updated')}</Success>}
                    <Submit busy={update.isPending}>{t('users.save')}</Submit>
                  </form>
                )}
              </div>
            )
          )}
        </Modal>
      )}
    </>
  );
}
