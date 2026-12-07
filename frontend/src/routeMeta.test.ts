import { describe, expect, it } from 'vitest';
import { breadcrumbFor, titleFor } from './routeMeta';

describe('route meta', () => {
  it('names nested routes before their parents', () => {
    expect(titleFor('/instructor/new')).toBe('Yeni kurs');
    expect(titleFor('/instructor/course-1')).toBe('Kurs düzenleyici');
    expect(titleFor('/instructor')).toBe('Kurslarım');
    expect(titleFor('/admin/users')).toBe('Kullanıcılar');
    expect(titleFor('/admin')).toBe('Yönetici paneli');
    expect(titleFor('/missing')).toBe('Sayfa bulunamadı');
  });
  it('groups pages into product areas', () => {
    expect(breadcrumbFor('/media')).toBe('Eğitmen stüdyosu');
    expect(breadcrumbFor('/admin/audit')).toBe('Yönetim');
    expect(breadcrumbFor('/security')).toBe('Hesabım');
    expect(breadcrumbFor('/catalog')).toBe('Kursları keşfet');
  });
});
