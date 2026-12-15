import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import type { InboxPage } from '../types';
import { api, body, date } from '../api';
import { useAuth } from '../auth';
import { ErrorBox, Field, Loading, PageTitle, Submit, Success } from '../ui';
import { t } from '../i18n';
interface Preferences {
  learningEmails: boolean;
  announcements: boolean;
  weeklyTargetMinutes: number;
  deadlineReminders?: boolean | null;
  timeZone?: string | null;
}
const deviceZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
/** IANA zones the browser knows, with the stored and device zones always present. */
function zoneOptions(stored?: string | null): string[] {
  const intl = Intl as unknown as { supportedValuesOf?: (key: string) => string[] };
  const all = intl.supportedValuesOf?.('timeZone') ?? [];
  return [...new Set([deviceZone(), ...(stored ? [stored] : []), ...all])];
}
export default function Security() {
  const client = useQueryClient();
  const { session, signOut } = useAuth();
  const [setup, setSetup] = useState<{ secret: string; uri: string }>();
  const [exporting, setExporting] = useState(false),
    [exportError, setExportError] = useState<unknown>();
  const preferences = useQuery({
    queryKey: ['preferences'],
    queryFn: ({ signal }) => api<Preferences>('/users/me/preferences', { signal }),
  });
  const sessions = useQuery({
    queryKey: ['sessions'],
    queryFn: ({ signal }) =>
      api<{ id: string; created_at: string; last_seen_at: string; expires_at: string }[]>(
        '/users/me/sessions',
        { signal },
      ),
  });
  const mfa = useQuery({
    queryKey: ['mfa'],
    queryFn: ({ signal }) => api<{ enabled: boolean }>('/users/me/mfa', { signal }),
  });
  const change = useMutation({
    mutationFn: ({
      path,
      data,
      method = 'POST',
    }: {
      path: string;
      data?: unknown;
      method?: string;
    }) => api(path, { method, body: data === undefined ? undefined : body(data) }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['preferences'] });
      void client.invalidateQueries({ queryKey: ['mfa'] });
      void client.invalidateQueries({ queryKey: ['sessions'] });
      setSetup(undefined);
    },
  });
  const enroll = useMutation({
    mutationFn: (password: string) =>
      api<{ secret: string; uri: string }>('/users/me/mfa/setup', {
        method: 'POST',
        body: body({ password }),
      }),
    onSuccess: setSetup,
  });
  /** Every in-app notice, page by page (the inbox API is paginated). */
  async function allNotices() {
    const notices: unknown[] = [];
    for (let page = 0; page < 100; page++) {
      const result = await api<InboxPage>(`/notifications/inbox?page=${page}&size=50`);
      notices.push(...result.content);
      if (page + 1 >= result.totalPages) break;
    }
    return notices;
  }
  async function download() {
    setExporting(true);
    setExportError(null);
    try {
      const [account, learning, courses, notifications] = await Promise.all([
        api('/users/me/export'),
        api('/enrollments/learning/export'),
        api('/courses/learning/export'),
        allNotices(),
      ]);
      const blob = new Blob(
        [
          JSON.stringify(
            { exportedAt: new Date().toISOString(), account, learning, courses, notifications },
            null,
            2,
          ),
        ],
        { type: 'application/json' },
      );
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'ileri-kisisel-verilerim.json';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch (e) {
      setExportError(e);
    } finally {
      setExporting(false);
    }
  }
  return (
    <>
      <PageTitle title={t('security.title')} description={t('security.description')} />
      {change.error && <ErrorBox error={change.error} />}{' '}
      {change.isSuccess && <Success>{t('security.saved')}</Success>}
      <section className="panel">
        <h2>{t('security.prefsTitle')}</h2>
        {preferences.isPending ? (
          <Loading />
        ) : preferences.error ? (
          <ErrorBox error={preferences.error} />
        ) : (
          <form
            key={JSON.stringify(preferences.data)}
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              change.mutate({
                path: '/users/me/preferences',
                method: 'PUT',
                data: {
                  learningEmails: f.has('learningEmails'),
                  announcements: f.has('announcements'),
                  weeklyTargetMinutes: Number(f.get('target')),
                  deadlineReminders: f.has('deadlineReminders'),
                  timeZone: String(f.get('timeZone') || deviceZone()),
                },
              });
            }}
          >
            <Field label={t('security.weeklyTarget')}>
              <input
                name="target"
                type="number"
                required
                min={10}
                max={3000}
                defaultValue={preferences.data?.weeklyTargetMinutes}
              />
            </Field>
            <label className="checkbox-field">
              <input
                name="learningEmails"
                type="checkbox"
                defaultChecked={preferences.data?.learningEmails}
              />{' '}
              {t('security.learningEmails')}
            </label>
            <label className="checkbox-field">
              <input
                name="announcements"
                type="checkbox"
                defaultChecked={preferences.data?.announcements}
              />{' '}
              {t('security.announcementEmails')}
            </label>
            <label className="checkbox-field">
              <input
                name="deadlineReminders"
                type="checkbox"
                aria-describedby="reminder-hint"
                defaultChecked={preferences.data?.deadlineReminders ?? true}
              />{' '}
              {t('security.deadlineReminders')}
            </label>
            <p id="reminder-hint" className="muted small">
              {t('security.deadlineRemindersHint')}
            </p>
            <Field label={t('security.timeZone')}>
              <select name="timeZone" defaultValue={preferences.data?.timeZone || deviceZone()}>
                {zoneOptions(preferences.data?.timeZone).map((zone, i) => (
                  <option key={zone} value={zone}>
                    {i === 0 ? t('security.timeZoneBrowser', { zone }) : zone}
                  </option>
                ))}
              </select>
            </Field>
            <p className="muted">{t('security.securityEmails')}</p>
            <Submit busy={change.isPending}>{t('security.savePrefs')}</Submit>
          </form>
        )}
      </section>
      <section className="panel">
        <h2>{t('security.mfaTitle')}</h2>
        <p>{t('security.mfaText')}</p>
        {mfa.error && <ErrorBox error={mfa.error} />}{' '}
        {mfa.data?.enabled ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              change.mutate(
                { path: '/users/me/mfa', method: 'DELETE', data: { code: f.get('code') } },
                {
                  onSuccess: () => signOut(t('auth.notice.mfaDisabled')),
                },
              );
            }}
          >
            <p className="notice success">{t('security.mfaOn')}</p>
            <Field label={t('security.mfaCode')}>
              <input
                name="code"
                required
                pattern="[0-9]{6}"
                inputMode="numeric"
                autoComplete="one-time-code"
              />
            </Field>
            <Submit busy={change.isPending}>{t('security.mfaDisable')}</Submit>
          </form>
        ) : setup ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              change.mutate({ path: '/users/me/mfa/confirm', data: { code: f.get('code') } });
            }}
          >
            <p>{t('security.mfaKey')}</p>
            <code className="mfa-secret">{setup.secret}</code>
            <Field label={t('security.mfaGenerated')}>
              <input
                name="code"
                required
                pattern="[0-9]{6}"
                inputMode="numeric"
                autoComplete="one-time-code"
              />
            </Field>
            <Submit busy={change.isPending}>{t('security.mfaEnable')}</Submit>
          </form>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              enroll.mutate(String(f.get('password')));
            }}
          >
            <Field label={t('security.currentPassword')}>
              <input name="password" type="password" autoComplete="current-password" required />
            </Field>
            <Submit busy={enroll.isPending}>{t('security.mfaStart')}</Submit>
          </form>
        )}
        {enroll.error && <ErrorBox error={enroll.error} />}
      </section>
      <section className="panel">
        <h2>{t('security.sessions')}</h2>
        {sessions.error && <ErrorBox error={sessions.error} />}{' '}
        {sessions.data?.map((s) => (
          <article key={s.id} className="lesson-row">
            <span>
              {t('security.sessionLine', {
                opened: date(s.created_at),
                seen: date(s.last_seen_at),
              })}
            </span>
            <button
              className="button secondary small"
              disabled={change.isPending}
              onClick={() =>
                change.mutate({ path: `/users/me/sessions/${s.id}`, method: 'DELETE' })
              }
            >
              {t('security.endSession')}
            </button>
          </article>
        ))}
        <button
          className="text-button danger"
          onClick={() =>
            change.mutate(
              { path: '/users/me/sessions', method: 'DELETE' },
              {
                onSuccess: () => signOut(t('auth.notice.sessionsEnded')),
              },
            )
          }
        >
          {t('security.endAll')}
        </button>
      </section>
      {!session?.user.emailVerified && (
        <section className="panel">
          <h2>{t('security.emailVerify')}</h2>
          <button
            className="button secondary"
            onClick={() =>
              change.mutate({
                path: '/auth/resend-verification',
                data: { email: session?.user.email },
              })
            }
          >
            {t('security.resend')}
          </button>
        </section>
      )}
      <section className="panel">
        <h2>{t('security.personalData')}</h2>
        <button className="button secondary" disabled={exporting} onClick={() => void download()}>
          {exporting ? t('security.exporting') : t('security.export')}
        </button>
        {!!exportError && <ErrorBox error={exportError} />}
        <p>{t('security.deletionText')}</p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            if (window.confirm(t('security.confirmDeletion')))
              change.mutate(
                { path: '/users/me/erasure', data: { password: f.get('password') } },
                {
                  onSuccess: () => signOut(t('auth.notice.erasureRequested')),
                },
              );
          }}
        >
          <Field label={t('security.deletionPassword')}>
            <input name="password" required type="password" autoComplete="current-password" />
          </Field>
          <Submit busy={change.isPending}>{t('security.deletionSubmit')}</Submit>
        </form>
        <Link to="/support">{t('security.contactSupport')}</Link>
      </section>
    </>
  );
}
