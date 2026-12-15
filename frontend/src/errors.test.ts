import { afterEach, describe, expect, it, vi } from 'vitest';

const store = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (key: string) => store.get(key) ?? null,
  setItem: (key: string, value: string) => void store.set(key, value),
});
vi.stubGlobal('document', { documentElement: { lang: 'tr' } });
vi.stubGlobal('window', { location: { origin: 'https://learn.example' }, dispatchEvent: vi.fn() });

const { loadLocale, setLocale } = await import('./i18n');
await loadLocale('en');
const { api, describeError, ApiError } = await import('./api');

describe('API errors', () => {
  afterEach(() => setLocale('tr'));

  it('translates stable codes in English and keeps the specific Turkish sentence in Turkish', () => {
    setLocale('en');
    expect(describeError('DEADLINE_PASSED', 409, 'Bu testin son tarihi geçti')).toBe(
      'The deadline for this quiz has passed.',
    );
    setLocale('tr');
    expect(describeError('DEADLINE_PASSED', 409, 'Bu testin son tarihi geçti')).toBe(
      'Bu testin son tarihi geçti',
    );
  });

  it('falls back to the status category for codes it does not know', () => {
    setLocale('en');
    expect(describeError('SOMETHING_NEW', 404, 'Yeni bir hata')).toBe(
      'The requested item was not found.',
    );
  });

  it('describes connectivity and rate limits itself, with the wait time', () => {
    setLocale('tr');
    expect(describeError('RATE_LIMITED', 429, 'Çok fazla istek', undefined, 7)).toContain(
      '7 saniye',
    );
    setLocale('en');
    expect(describeError('NETWORK_ERROR', 0)).toMatch(/could not be reached/);
  });

  it('explains validation errors field by field', () => {
    setLocale('en');
    expect(
      describeError('VALIDATION_FAILED', 400, 'Validasyon hatası', [
        { field: 'title', rule: 'Size', min: 10, max: 200 },
        { field: 'email', rule: 'Email' },
        { field: 'mystery', rule: 'Weird' },
      ]),
    ).toBe(
      'Title must be between 10 and 200 characters. Email must be a valid email address. mystery is not valid.',
    );
  });

  it('carries code, wait time and fields on the thrown error', async () => {
    setLocale('en');
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              success: false,
              code: 'RATE_LIMITED',
              retryAfterSeconds: 3,
              message: 'x',
            }),
            { status: 429, headers: { 'Content-Type': 'application/json' } },
          ),
      ),
    );
    const error = await api('/courses').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 429, code: 'RATE_LIMITED', retryAfter: 3 });
    expect((error as Error).message).toBe('Too many requests. Please try again in 3 seconds.');
  });

  it('reports a lost connection as a network error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))),
    );
    const error = await api('/courses').catch((e: unknown) => e);
    expect(error).toMatchObject({ status: 0, code: 'NETWORK_ERROR' });
  });
});
