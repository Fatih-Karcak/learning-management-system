import { describe, expect, it } from 'vitest';
import { adminLinksFor, breadcrumbFor, titleFor } from './routeMeta';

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

describe('adminLinksFor', () => {
  it('limits moderators to course review pages', () => {
    expect(adminLinksFor('MODERATION').map((l) => l.to)).toEqual([
      '/admin/courses',
      '/admin/categories',
    ]);
  });
  it('gives support staff support, enrollment and operations pages', () => {
    expect(adminLinksFor('SUPPORT').map((l) => l.to)).toEqual([
      '/admin/enrollments',
      '/admin/support',
      '/admin/operations',
    ]);
  });
  it('gives full administrators every page', () => {
    expect(adminLinksFor()).toHaveLength(8);
  });
});
