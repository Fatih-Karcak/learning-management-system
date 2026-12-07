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
