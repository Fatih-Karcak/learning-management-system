import { useMemo, useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Elements, PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js';
import { loadStripe } from '@stripe/stripe-js';
import { ArrowLeft, LockKeyhole } from 'lucide-react';
import { api, body, money } from '../api';
import type { Course, Payment, PaymentIntent } from '../types';
import { Cover, ErrorBox, Field, Loading, PageTitle, Submit, Success } from '../ui';
import { getLocale, t } from '../i18n';
import { resolvedTheme, useThemeChoice } from '../preferences';

function PaymentForm({ courseId, paymentId }: { courseId: string; paymentId: string }) {
  const stripe = useStripe();
  const navigate = useNavigate();
  const elements = useElements();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!stripe || !elements) return;
    setBusy(true);
    setError(null);
    try {
      const result = await stripe.confirmPayment({
        elements,
        confirmParams: {
          return_url: `${window.location.origin}/checkout/${courseId}?payment=${encodeURIComponent(paymentId)}`,
        },
        redirect: 'if_required',
      });
      if (result.error) throw new Error(result.error.message || t('checkout.failed'));
      navigate(`/checkout/${courseId}?payment=${encodeURIComponent(paymentId)}`, { replace: true });
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit}>
      <PaymentElement />
      {!!error && <ErrorBox error={error} />}
      <div className="form-actions">
        <Submit busy={busy || !stripe}>{t('checkout.pay')}</Submit>
      </div>
    </form>
  );
}
function PaymentStatus({ paymentId }: { paymentId: string }) {
  const payment = useQuery({
    queryKey: ['payment', paymentId],
    queryFn: ({ signal }) => api<Payment>(`/payments/${paymentId}`, { signal }),
    refetchInterval: (q) =>
      ['PENDING', 'PROCESSING'].includes(q.state.data?.status || '') ? 5000 : false,
  });
  if (payment.isPending) return <Loading />;
  if (payment.error) return <ErrorBox error={payment.error} retry={() => void payment.refetch()} />;
  if (payment.data?.status === 'COMPLETED')
    return (
      <>
        <Success>{t('checkout.verified')}</Success>
        <p>{t('checkout.soon')}</p>
        <Link className="button primary" to="/my-learning">
          {t('checkout.goLearning')}
        </Link>
      </>
    );
  if (['FAILED', 'CANCELLED'].includes(payment.data?.status || ''))
    return <ErrorBox error={new Error(t('checkout.failedCheck'))} />;
  return (
    <>
      <div className="notice warning">{t('checkout.pending')}</div>
      <Link className="button secondary" to="/payments">
        {t('checkout.viewPayments')}
      </Link>
    </>
  );
}
export default function Checkout() {
  const { courseId } = useParams();
  const themeChoice = useThemeChoice();
  const [params] = useSearchParams();
  const paymentId = params.get('payment');
  const [intent, setIntent] = useState<PaymentIntent>();
  const [error, setError] = useState<unknown>();
  const [busy, setBusy] = useState(false);
  const key = import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY;
  const stripe = useMemo(() => (key ? loadStripe(key) : null), [key]);
  const course = useQuery({
    queryKey: ['course', courseId],
    queryFn: ({ signal }) => api<Course>(`/courses/${courseId}`, { signal }),
  });
  async function begin(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const f = new FormData(e.currentTarget);
    try {
      const result = await api<PaymentIntent>('/payments/intent', {
        method: 'POST',
        body: body({ courseId, couponCode: String(f.get('couponCode') || '').trim() || undefined }),
      });
      if (!result.clientSecret) throw new Error(t('checkout.intentFailed'));
      setIntent(result);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }
  if (course.isPending) return <Loading />;
  if (course.error) return <ErrorBox error={course.error} />;
  const c = course.data!;
  return (
    <>
      <Link className="back-link" to={`/courses/${courseId}`}>
        <ArrowLeft size={16} /> {t('checkout.back')}
      </Link>
      <PageTitle
        eyebrow={t('checkout.eyebrow')}
        title={t('checkout.title')}
        description={t('checkout.description')}
      />
      <div className="checkout-layout">
        <section className="panel">
          <h2>
            <LockKeyhole size={20} /> {t('checkout.secure')}
          </h2>
          {paymentId ? (
            <PaymentStatus paymentId={paymentId} />
          ) : !key ? (
            <div className="notice warning">{t('checkout.unavailable')}</div>
          ) : intent?.clientSecret && stripe ? (
            <Elements
              stripe={stripe}
              options={{
                clientSecret: intent.clientSecret,
                locale: getLocale(),
                appearance:
                  resolvedTheme(themeChoice) === 'dark'
                    ? {
                        theme: 'night',
                        variables: { colorPrimary: '#bde8dc', borderRadius: '10px' },
                      }
                    : {
                        theme: 'stripe',
                        variables: { colorPrimary: '#173e35', borderRadius: '10px' },
                      },
              }}
            >
              <PaymentForm courseId={courseId!} paymentId={intent.paymentId} />
            </Elements>
          ) : (
            <form onSubmit={begin}>
              {c.price === 0 && <p className="notice warning">{t('checkout.freeNote')}</p>}
              <Field label={t('checkout.coupon')}>
                <input name="couponCode" placeholder={t('checkout.couponPlaceholder')} />
              </Field>
              {!!error && <ErrorBox error={error} />}
              <Submit busy={busy}>{t('checkout.next')}</Submit>
            </form>
          )}
        </section>
        <aside className="panel order-summary">
          <Cover course={c} />
          <h3>{c.title}</h3>
          <p>{c.instructorName}</p>
          <div className="order-total">
            <span>{t('checkout.total')}</span>
            <strong>
              {intent ? money(intent.amount, intent.currency) : money(c.discountPrice ?? c.price)}
            </strong>
          </div>
          <small>{t('checkout.stripe')}</small>
        </aside>
      </div>
    </>
  );
}
