import { intlLocale, labelMap, t } from './i18n';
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
export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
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
    throw new ApiError(t('api.unreachable'), 0);
  }
  const payload = await response.json().catch(() => null);
  if (!response.ok || payload?.success === false) {
    const known = [401, 403, 404, 413, 429, 502, 503];
    const message =
      payload?.message ||
      (known.includes(response.status)
        ? t(`api.status${response.status}` as Parameters<typeof t>[0])
        : t('api.failed'));
    throw new ApiError(message, response.status);
  }
  return payload?.data as T;
}
export const body = (data: unknown) => JSON.stringify(data);
export const money = (value: number, currency = 'TRY') =>
  new Intl.NumberFormat(intlLocale(), {
    style: 'currency',
    currency,
    maximumFractionDigits: 2,
  }).format(value || 0);
export const date = (value: string) =>
  new Intl.DateTimeFormat(intlLocale(), { dateStyle: 'medium' }).format(new Date(value));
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
