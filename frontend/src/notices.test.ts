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
const { noticeBody, noticeTitle } = await import('./pages/Notifications');

describe('inbox notices', () => {
  afterEach(() => setLocale('tr'));

  it('renders a graded notice in the reader language from its params', () => {
    const notice = {
      kind: 'ASSIGNMENT_GRADED',
      subject: 'Ödeviniz değerlendirildi',
      message: 'Ödev 1\n\nİyi iş',
      params: { lesson: 'Ödev 1', status: 'ACCEPTED', score: 85, feedback: 'İyi iş' },
    };
    setLocale('en');
    expect(noticeTitle(notice)).toBe('Your assignment was reviewed');
    expect(noticeBody(notice)).toBe('Ödev 1: accepted · 85/100\n\nİyi iş');
    setLocale('tr');
    expect(noticeBody(notice)).toBe('Ödev 1: kabul edildi · 85/100\n\nİyi iş');
  });

  it('never shows a score that was not given', () => {
    setLocale('en');
    expect(
      noticeBody({
        kind: 'ASSIGNMENT_GRADED',
        message: '',
        params: { lesson: 'Essay', status: 'CHANGES_REQUESTED' },
      }),
    ).toBe('Essay: changes requested');
  });

  it('renders reminders with the due date and keeps old notices as stored', () => {
    setLocale('en');
    const reminder = {
      kind: 'DEADLINE_FINAL',
      subject: 'Ödev teslimine az kaldı',
      message: 'Ödev 1 · Python',
      params: {
        lesson: 'Ödev 1',
        course: 'Python',
        type: 'ASSIGNMENT',
        dueAt: '2026-12-15T21:00:00Z',
      },
    };
    expect(noticeTitle(reminder)).toBe('Deadline is close');
    expect(noticeBody(reminder)).toMatch(/^Ödev 1 \(Python\) · due .*2026/);
    expect(noticeBody({ kind: 'ASSIGNMENT_GRADED', message: 'legacy text', params: null })).toBe(
      'legacy text',
    );
    expect(noticeBody({ kind: 'ANNOUNCEMENT', message: 'Duyuru', params: { x: 1 } })).toBe(
      'Duyuru',
    );
  });
});
