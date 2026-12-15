import { getLocale, hasMessage, intlLocale, labelMap, t, type MessageKey } from './i18n';
const base = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');
let token: string | null = null;
let refresher: (() => Promise<boolean>) | null = null;
let refreshFlight: Promise<boolean> | null = null;
export function setTokenRefresher(handler: (() => Promise<boolean>) | null) {
  refresher = handler;
}
export async function refreshAuthentication() {
  if (!refresher) return false;
  if (!refreshFlight)
    refreshFlight = refresher().finally(() => {
      refreshFlight = null;
    });
  return refreshFlight;
}
export async function authenticatedFetch(
  path: string,
  options: RequestInit = {},
): Promise<Response> {
  let sentToken = token;
  const send = async () => {
    sentToken = token;
    const headers = new Headers(options.headers);
    if (sentToken) headers.set('Authorization', `Bearer ${sentToken}`);
    else headers.delete('Authorization');
    return fetch(apiUrl(path), { ...options, headers });
  };
  let response = await send();
  if (response.status === 401 && !/^(?:\/api\/v1)?\/auth\//.test(path)) {
    if (token && sentToken !== token) response = await send();
    else if (await refreshAuthentication()) response = await send();
  }
  if (response.status === 401 && sentToken === token)
    window.dispatchEvent(new Event('lms:unauthorized'));
  return response;
}

export async function fetchResource(path: string): Promise<Blob> {
  if (!/^\/api\/v1\/media\/resources\/[0-9a-f-]{36}$/i.test(path))
    throw new ApiError(t('api.invalidFile'), 400);
  const response = await authenticatedFetch(path);
  if (!response.ok) throw new ApiError(t('api.downloadFailed'), response.status);
  return response.blob();
}
export function setAccessToken(value: string | null) {
  token = value;
}
export function getAccessToken() {
  return token;
}
export interface FieldError {
  field: string;
  rule: string;
  min?: number;
  max?: number;
}
export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    /** Stable error code from the server (e.g. DEADLINE_PASSED), or one derived from the status. */
    public code = statusCode(status),
    /** Seconds the server asked us to wait before retrying (429/503). */
    public retryAfter?: number,
    public fields?: FieldError[],
  ) {
    super(message);
    this.name = 'ApiError';
  }
}
/** Error category for responses that carry no code of their own. */
export function statusCode(status: number) {
  return status === 0
    ? 'NETWORK_ERROR'
    : status === 400
      ? 'BAD_REQUEST'
      : status === 401
        ? 'AUTHENTICATION_REQUIRED'
        : status === 403
          ? 'ACCESS_DENIED'
          : status === 404
            ? 'NOT_FOUND'
            : status === 409
              ? 'CONFLICT'
              : status === 413
                ? 'PAYLOAD_TOO_LARGE'
                : status === 429
                  ? 'RATE_LIMITED'
                  : status === 502 || status === 503 || status === 504
                    ? 'SERVICE_UNAVAILABLE'
                    : status >= 500
                      ? 'SERVER_ERROR'
                      : 'REQUEST_FAILED';
}
/**
 * The text shown for a failed request, in the current language. A known code is translated here;
 * the server's own sentence is a fallback for codes this client does not know yet (it is written in
 * Turkish, so it is only used in Turkish).
 */
export function describeError(
  code: string,
  status: number,
  serverMessage?: string | null,
  fields?: FieldError[],
  retryAfter?: number,
): string {
  if (code === 'VALIDATION_FAILED' && fields?.length) {
    const lines = fields.map((f) => {
      const label = `field.${f.field}`;
      const field = hasMessage(label) ? t(label) : f.field;
      const rule = hasMessage(`error.rule.${f.rule}`)
        ? `error.rule.${f.rule}`
        : 'error.rule.Invalid';
      return t(rule as MessageKey, { field, min: f.min ?? '', max: f.max ?? '' });
    });
    return [...new Set(lines)].join(' ');
  }
  // The server writes its sentences in Turkish and they are often more specific than the code
  // (e.g. which file limit was hit), so Turkish keeps them; other languages translate the code.
  // Connectivity problems are always described by the client, which knows what actually failed.
  const infrastructure = ['RATE_LIMITED', 'NETWORK_ERROR', 'SERVICE_UNAVAILABLE', 'SERVER_ERROR'];
  if (serverMessage && getLocale() === 'tr' && !infrastructure.includes(code)) return serverMessage;
  if (code === 'RATE_LIMITED' && retryAfter)
    return t('error.RATE_LIMITED_WAIT', { seconds: retryAfter });
  const key = `error.${code}`;
  if (hasMessage(key)) return t(key);
  if (serverMessage && getLocale() === 'tr') return serverMessage;
  const generic = `error.${statusCode(status)}`;
  return hasMessage(generic) ? t(generic) : t('api.failed');
}
export function apiUrl(path: string) {
  return `${base}${path.startsWith('/api/') ? path : `/api/v1${path}`}`;
}
export function safeUrl(value?: string | null): string | undefined {
  if (!value) return undefined;
  try {
    const u = new URL(value, window.location.origin);
    return ['http:', 'https:'].includes(u.protocol) ? u.href : undefined;
  } catch {
    return undefined;
  }
}
export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (options.body && !(options.body instanceof FormData))
    headers.set('Content-Type', 'application/json');
  let response: Response;
  try {
    response = await authenticatedFetch(path, { ...options, headers });
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw e;
    throw new ApiError(describeError('NETWORK_ERROR', 0), 0);
  }
  const payload = await response.json().catch(() => null);
  if (!response.ok || payload?.success === false) throw apiErrorFrom(response, payload);
  return payload?.data as T;
}
/** The ApiError for a failed response: stable code, retry hint and field problems. */
function apiErrorFrom(
  response: Response,
  payload: { code?: string; message?: string; retryAfterSeconds?: number; fields?: unknown } | null,
) {
  const status = response.ok ? 400 : response.status;
  const code: string = payload?.code || statusCode(status);
  const header = Number(response.headers.get('Retry-After'));
  const retryAfter = payload?.retryAfterSeconds ?? (header > 0 ? header : undefined);
  const fields = Array.isArray(payload?.fields) ? (payload.fields as FieldError[]) : undefined;
  return new ApiError(
    describeError(code, status, payload?.message, fields, retryAfter),
    status,
    code,
    retryAfter,
    fields,
  );
}

/**
 * Downloads an authenticated file response (such as a CSV export) and saves it under the name
 * the server suggests. Errors arrive as the usual JSON body and are thrown as an ApiError.
 */
export async function downloadFile(path: string, fallbackName: string): Promise<void> {
  let response: Response;
  try {
    response = await authenticatedFetch(path);
  } catch {
    throw new ApiError(describeError('NETWORK_ERROR', 0), 0);
  }
  if (!response.ok) throw apiErrorFrom(response, await response.json().catch(() => null));
  const disposition = response.headers.get('Content-Disposition') ?? '';
  const name = /filename="?([^";]+)"?/.exec(disposition)?.[1] ?? fallbackName;
  const link = document.createElement('a');
  link.href = URL.createObjectURL(await response.blob());
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}
/**
 * Sends a multipart upload with progress reports (fetch cannot report upload progress). Uses the
 * same token and one refresh on 401 as api(); an abort signal stops the transfer.
 */
export function uploadWithProgress<T>(
  path: string,
  data: FormData,
  onProgress: (fraction: number) => void,
  signal?: AbortSignal,
): Promise<T> {
  const send = () =>
    new Promise<{ status: number; text: string; retryAfter: string | null }>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', apiUrl(path));
      if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
      xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
      xhr.onload = () =>
        resolve({
          status: xhr.status,
          text: xhr.responseText,
          retryAfter: xhr.getResponseHeader('Retry-After'),
        });
      xhr.onerror = () => reject(new ApiError(describeError('NETWORK_ERROR', 0), 0));
      xhr.onabort = () => reject(new DOMException('Upload aborted', 'AbortError'));
      signal?.addEventListener('abort', () => xhr.abort(), { once: true });
      xhr.send(data);
    });
  return (async () => {
    let result = await send();
    if (result.status === 401 && (await refreshAuthentication())) result = await send();
    let payload: Record<string, unknown> | null = null;
    try {
      payload = JSON.parse(result.text);
    } catch {
      payload = null;
    }
    if (result.status < 200 || result.status >= 300 || payload?.success === false)
      throw apiErrorFrom(
        new Response(null, {
          status: result.status >= 200 && result.status < 600 ? result.status : 500,
          headers: result.retryAfter ? { 'Retry-After': result.retryAfter } : {},
        }),
        payload as Parameters<typeof apiErrorFrom>[1],
      );
    onProgress(1);
    return payload?.data as T;
  })();
}
export const body = (data: unknown) => JSON.stringify(data);
export const money = (value: number, currency = 'TRY') =>
  new Intl.NumberFormat(intlLocale(), {
    style: 'currency',
    currency,
    maximumFractionDigits: 2,
  }).format(value || 0);
/**
 * Parses a time sent by the API. Newer endpoints send absolute instants ("…Z"); older ones send
 * UTC wall-clock values without a zone ("2026-03-01T09:00:00"), which `new Date()` would read as
 * the viewer's local time (three hours off in Istanbul). Both are treated as UTC here.
 */
export function serverDate(value: string | number | Date): Date {
  if (value instanceof Date || typeof value === 'number') return new Date(value);
  const zoneless = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(value);
  return new Date(zoneless ? `${value.replace(' ', 'T')}Z` : value);
}
export const date = (value: string) =>
  new Intl.DateTimeFormat(intlLocale(), { dateStyle: 'medium' }).format(serverDate(value));
/** Date and time in the viewer's own time zone. */
export const dateTime = (value: string) =>
  new Intl.DateTimeFormat(intlLocale(), { dateStyle: 'medium', timeStyle: 'short' }).format(
    serverDate(value),
  );
export const number = (value: number, digits = 1) =>
  new Intl.NumberFormat(intlLocale(), { maximumFractionDigits: digits }).format(value);
/** "in 3 days" / "2 hours ago", in the current language. */
export function relativeTime(value: string, now = Date.now()) {
  const diff = serverDate(value).getTime() - now;
  const abs = Math.abs(diff);
  const units: [Intl.RelativeTimeFormatUnit, number][] = [
    ['day', 86400000],
    ['hour', 3600000],
    ['minute', 60000],
  ];
  const format = new Intl.RelativeTimeFormat(intlLocale(), { numeric: 'auto' });
  for (const [unit, size] of units)
    if (abs >= size || unit === 'minute') return format.format(Math.round(diff / size), unit);
  return format.format(0, 'minute');
}
/** Today's calendar date (YYYY-MM-DD) in the viewer's time zone. */
export function localDay(d = new Date()) {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
/** ISO instant -> value for <input type="datetime-local"> in the viewer's time zone. */
export function toLocalInput(value?: string | null) {
  if (!value) return '';
  const d = serverDate(value);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
/** <input type="datetime-local"> value (viewer's local time) -> ISO instant in UTC. */
export function fromLocalInput(value: string): string | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}
export const levels = labelMap('level', ['BEGINNER', 'INTERMEDIATE', 'ADVANCED', 'ALL_LEVELS']);
export const roleLabels = labelMap('role', ['STUDENT', 'INSTRUCTOR', 'ADMIN']);
export const lessonTypes = labelMap('lessonType', ['VIDEO', 'ARTICLE', 'QUIZ', 'ASSIGNMENT']);
export const statusLabels: Record<string, string> = labelMap('status', [
  'PARTIALLY_REFUNDED',
  'ACTIVE',
  'COMPLETED',
  'REFUNDED',
  'CANCELLED',
  'PENDING',
  'SUCCESS',
  'SUCCEEDED',
  'FAILED',
  'PROCESSING',
  'READY',
  'DRAFT',
  'PUBLISHED',
  'PENDING_REVIEW',
  'ARCHIVED',
  'SENT',
  'IN_PROGRESS',
  'NOT_STARTED',
  'APPROVED',
  'REJECTED',
  'SUBMITTED',
  'ACCEPTED',
  'CHANGES_REQUESTED',
  'BANNED',
  'INACTIVE',
  'PENDING_VERIFICATION',
]);
