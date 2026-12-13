import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, BookOpen, MailCheck, Sparkles } from 'lucide-react';
import { api, body } from '../api';
import { useAuth } from '../auth';
import type { Auth, User } from '../types';
import { ErrorBox, Field, Loading, Submit, Success } from '../ui';
import { t } from '../i18n';

export function AuthPage({ register = false }: { register?: boolean }) {
  const { session, signIn, notice } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  // The two-step code is only needed for accounts with TOTP enabled, so it stays hidden until the
  // user asks for it or the server says a code is required.
  const [askOtp, setAskOtp] = useState(false);
  const requested = location.state?.from;
  const next =
    typeof requested === 'string' && requested.startsWith('/') && !requested.startsWith('//')
      ? requested
      : '/';
  if (session) return <Navigate to={next} replace />;
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const form = Object.fromEntries(new FormData(e.currentTarget));
    if (form.otp === '') delete form.otp;
    try {
      const auth = await api<Auth>(`/auth/${register ? 'register' : 'login'}`, {
        method: 'POST',
        body: body(form),
      });
      signIn(auth);
      navigate(next, { replace: true });
    } catch (e) {
      setError(e);
      if (!register && e instanceof Error && /doğrulama kodu/i.test(e.message)) setAskOtp(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="auth-layout">
      <div className="auth-story">
        <span className="eyebrow">
          <Sparkles size={15} /> {t('auth.eyebrow')}
        </span>
        <h1>
          {t('auth.storyTitle1')}
          <br />
          {t('auth.storyTitle2')} <em>{t('auth.storyTitleEm')}</em>
        </h1>
        <p>{t('auth.storyText')}</p>
        <div className="auth-art">
          <BookOpen size={100} strokeWidth={1} />
          <div className="floating-tag">{t('auth.storyTag')}</div>
        </div>
        <div className="story-footer">
          <span>{t('auth.step1')}</span>
          <span>{t('auth.step2')}</span>
          <span>{t('auth.step3')}</span>
        </div>
      </div>
      <section className="auth-form panel">
        <span className="eyebrow">{t('auth.formEyebrow')}</span>
        <h2>{register ? t('auth.registerTitle') : t('auth.loginTitle')}</h2>
        <p>{register ? t('auth.registerText') : t('auth.loginText')}</p>
        {error ? <ErrorBox error={error} /> : null}
        {!error && !register && notice ? <Success>{notice}</Success> : null}
        <form onSubmit={submit} key={String(register)}>
          {register && (
            <div className="form-grid">
              <Field label={t('auth.firstName')}>
                <input name="firstName" required maxLength={100} autoComplete="given-name" />
              </Field>
              <Field label={t('auth.lastName')}>
                <input name="lastName" required maxLength={100} autoComplete="family-name" />
              </Field>
            </div>
          )}
          <Field label={t('auth.email')}>
            <input
              name="email"
              type="email"
              required
              autoComplete="email"
              placeholder={t('auth.emailPlaceholder')}
            />
          </Field>
          <Field label={t('auth.password')} hint={register ? t('auth.passwordHint') : undefined}>
            <input
              name="password"
              type="password"
              minLength={register ? 12 : undefined}
              maxLength={register ? 72 : undefined}
              required
              autoComplete={register ? 'new-password' : 'current-password'}
            />
          </Field>
          {!register && askOtp && (
            <Field label={t('auth.otp')} hint={t('auth.otpHint')}>
              <input
                name="otp"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                maxLength={6}
                required
                autoFocus
              />
            </Field>
          )}
          {!register && (
            <div className="auth-links">
              <Link className="text-link" to="/forgot-password">
                {t('auth.forgot')}
              </Link>
              {!askOtp && (
                <button type="button" className="text-link" onClick={() => setAskOtp(true)}>
                  {t('auth.haveOtp')}
                </button>
              )}
            </div>
          )}
          {register && (
            <Field label={t('auth.joinAs')}>
              <select name="role">
                <option value="STUDENT">{t('auth.joinStudent')}</option>
                <option value="INSTRUCTOR">{t('auth.joinInstructor')}</option>
              </select>
            </Field>
          )}
          <Submit busy={busy}>{register ? t('auth.createAccount') : t('auth.signIn')}</Submit>
        </form>
        <div className="auth-switch">
          {register ? t('auth.haveAccount') : t('auth.noAccount')}{' '}
          <Link to={register ? '/login' : '/register'} state={location.state}>
            {register ? t('auth.signIn') : t('auth.joinFree')} <ArrowRight size={14} />
          </Link>
        </div>
      </section>
    </div>
  );
}
export function VerifyEmail() {
  const { session, updateUser } = useAuth();
  const [params] = useSearchParams();
  const token = params.get('token');
  const [error, setError] = useState<unknown>();
  const [done, setDone] = useState(false);
  const started = useRef<string | null>(null);
  useEffect(() => {
    if (token && started.current !== token) {
      started.current = token;
      setDone(false);
      setError(null);
      api(`/auth/verify-email?token=${encodeURIComponent(token)}`)
        .then(() => {
          setDone(true);
          if (session)
            void api<User>('/users/me')
              .then(updateUser)
              .catch(() => {});
        })
        .catch(setError);
    }
  }, [token, session, updateUser]);
  return (
    <section className="panel narrow centered">
      <MailCheck size={48} />
      <h1>{t('auth.verifyTitle')}</h1>
      {!token ? (
        <ErrorBox error={new Error(t('auth.verifyMissing'))} />
      ) : error ? (
        <ErrorBox error={error} />
      ) : done ? (
        <Success>{t('auth.verifyDone')}</Success>
      ) : (
        <Loading />
      )}
      <Link className="button primary" to="/login">
        {t('auth.signIn')}
      </Link>
    </section>
  );
}

export function RecoverPassword({ reset = false }: { reset?: boolean }) {
  const [params] = useSearchParams();
  const [busy, setBusy] = useState(false),
    [done, setDone] = useState(false),
    [error, setError] = useState<unknown>();
  if (reset && !params.get('token'))
    return (
      <section className="panel narrow">
        <h1>{t('auth.resetTitle')}</h1>
        <ErrorBox error={new Error(t('auth.resetMissing'))} />
        <Link className="button secondary" to="/forgot-password">
          {t('auth.requestNewLink')}
        </Link>
      </section>
    );
  return (
    <section className="panel narrow">
      <h1>{reset ? t('auth.resetTitle') : t('auth.forgotTitle')}</h1>
      {!reset && <p>{t('auth.forgotText')}</p>}
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          const data = new FormData(e.currentTarget);
          try {
            await api(reset ? '/auth/reset-password' : '/auth/forgot-password', {
              method: 'POST',
              body: body(
                reset
                  ? { token: params.get('token'), password: data.get('password') }
                  : { email: data.get('email') },
              ),
            });
            setDone(true);
          } catch (e) {
            setError(e);
          } finally {
            setBusy(false);
          }
        }}
      >
        {reset ? (
          <Field label={t('auth.newPassword')}>
            <input
              name="password"
              type="password"
              required
              minLength={12}
              maxLength={72}
              autoComplete="new-password"
            />
          </Field>
        ) : (
          <Field label={t('auth.email')}>
            <input name="email" type="email" required autoComplete="email" />
          </Field>
        )}
        <Submit busy={busy}>{reset ? t('auth.resetSubmit') : t('auth.forgotSubmit')}</Submit>
      </form>
      {done && <Success>{reset ? t('auth.resetDone') : t('auth.forgotDone')}</Success>}
      {!!error && <ErrorBox error={error} />}
      <Link to="/login">{t('auth.signIn')}</Link>
    </section>
  );
}
