/**
 * Human-readable names for routes. Used for the browser tab title and the top bar breadcrumb so
 * both stay in sync with the router instead of being hard-coded per page.
 */
const titles: [RegExp, string][] = [
  [/^\/$/, 'Genel bakış'],
  [/^\/catalog/, 'Kursları keşfet'],
  [/^\/courses\//, 'Kurs detayı'],
  [/^\/instructors\//, 'Eğitmen'],
  [/^\/login/, 'Giriş yap'],
  [/^\/register/, 'Ücretsiz katıl'],
  [/^\/forgot-password/, 'Parolamı unuttum'],
  [/^\/reset-password/, 'Yeni parola'],
  [/^\/verify-email/, 'E-posta doğrulama'],
  [/^\/certificates/, 'Sertifikalar'],
  [/^\/my-learning/, 'Öğrenim alanım'],
  [/^\/learn\//, 'Ders'],
  [/^\/checkout\//, 'Ödeme'],
  [/^\/payments/, 'Ödemeler'],
  [/^\/notifications/, 'Bildirimler'],
  [/^\/profile/, 'Hesap ayarları'],
  [/^\/security/, 'Güvenlik ve tercihler'],
  [/^\/support/, 'Destek'],
  [/^\/study-plan/, 'Çalışma planım'],
  [/^\/wishlist/, 'İstek listem'],
  [/^\/instructor\/new/, 'Yeni kurs'],
  [/^\/instructor\/.+/, 'Kurs düzenleyici'],
  [/^\/instructor/, 'Kurslarım'],
  [/^\/media/, 'Medya kitaplığı'],
  [/^\/admin\/users/, 'Kullanıcılar'],
  [/^\/admin\/courses/, 'Kurs onayları'],
  [/^\/admin\/categories/, 'Kategoriler'],
  [/^\/admin\/enrollments/, 'Kayıtlar'],
  [/^\/admin\/support/, 'Destek ve şikâyetler'],
  [/^\/admin\/operations/, 'İşletim ve veri talepleri'],
  [/^\/admin\/audit/, 'İşlem kayıtları'],
  [/^\/admin/, 'Yönetici paneli'],
];

export function titleFor(pathname: string) {
  return titles.find(([pattern]) => pattern.test(pathname))?.[1] ?? 'Sayfa bulunamadı';
}

/** Area shown in the top bar: which part of the product the user is currently in. */
export function breadcrumbFor(pathname: string) {
  if (/^\/(instructor|media)(\/|$)/.test(pathname)) return 'Eğitmen stüdyosu';
  if (/^\/admin(\/|$)/.test(pathname)) return 'Yönetim';
  if (/^\/(payments|notifications|profile|security|support)(\/|$)/.test(pathname)) return 'Hesabım';
  return titleFor(pathname);
}

export type AdminScope = 'FULL' | 'MODERATION' | 'SUPPORT';
const adminPages: { to: string; label: string; scopes: AdminScope[] }[] = [
  { to: '/admin', label: 'Genel durum', scopes: ['FULL'] },
  { to: '/admin/courses', label: 'Kurs onayları', scopes: ['FULL', 'MODERATION'] },
  { to: '/admin/users', label: 'Kullanıcılar', scopes: ['FULL'] },
  { to: '/admin/enrollments', label: 'Kayıtlar', scopes: ['FULL', 'SUPPORT'] },
  { to: '/admin/categories', label: 'Kategoriler', scopes: ['FULL', 'MODERATION'] },
  { to: '/admin/support', label: 'Destek ve şikâyetler', scopes: ['FULL', 'SUPPORT'] },
  { to: '/admin/operations', label: 'İşletim ve veri talepleri', scopes: ['FULL', 'SUPPORT'] },
  { to: '/admin/audit', label: 'İşlem kayıtları', scopes: ['FULL'] },
];

/**
 * Administration pages an administrator can open with their scope. The sidebar and the in-page
 * admin tabs both read this list so they cannot drift apart.
 */
export function adminLinksFor(scope: AdminScope = 'FULL') {
  return adminPages.filter((page) => page.scopes.includes(scope));
}
