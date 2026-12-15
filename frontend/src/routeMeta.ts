import { t, type MessageKey } from './i18n';

/**
 * Human-readable names for routes. Used for the browser tab title and the top bar breadcrumb so
 * both stay in sync with the router instead of being hard-coded per page.
 */
const titles: [RegExp, MessageKey][] = [
  [/^\/achievements/, 'route.achievements'],
  [/^\/$/, 'route.overview'],
  [/^\/catalog/, 'route.catalog'],
  [/^\/courses\//, 'route.course'],
  [/^\/instructors\//, 'route.instructor'],
  [/^\/login/, 'route.login'],
  [/^\/register/, 'route.register'],
  [/^\/forgot-password/, 'route.forgotPassword'],
  [/^\/reset-password/, 'route.resetPassword'],
  [/^\/verify-email/, 'route.verifyEmail'],
  [/^\/certificates/, 'route.certificates'],
  [/^\/my-learning/, 'route.myLearning'],
  [/^\/learn\//, 'route.lesson'],
  [/^\/checkout\//, 'route.checkout'],
  [/^\/payments/, 'route.payments'],
  [/^\/notifications/, 'route.notifications'],
  [/^\/profile/, 'route.profile'],
  [/^\/security/, 'route.security'],
  [/^\/support/, 'route.support'],
  [/^\/study-plan/, 'route.studyPlan'],
  [/^\/wishlist/, 'route.wishlist'],
  [/^\/grades/, 'route.grades'],
  [/^\/instructor\/new/, 'route.newCourse'],
  [/^\/instructor\/grading/, 'route.grading'],
  [/^\/instructor\/.+/, 'route.courseEditor'],
  [/^\/instructor/, 'route.myCourses'],
  [/^\/media/, 'route.media'],
  [/^\/admin\/users/, 'route.adminUsers'],
  [/^\/admin\/courses/, 'route.adminCourses'],
  [/^\/admin\/categories/, 'route.adminCategories'],
  [/^\/admin\/enrollments/, 'route.adminEnrollments'],
  [/^\/admin\/support/, 'route.adminSupport'],
  [/^\/admin\/operations/, 'route.adminOperations'],
  [/^\/admin\/audit/, 'route.adminAudit'],
  [/^\/admin/, 'route.admin'],
];

export function titleFor(pathname: string) {
  return t(titles.find(([pattern]) => pattern.test(pathname))?.[1] ?? 'route.notFound');
}

/** Area shown in the top bar: which part of the product the user is currently in. */
export function breadcrumbFor(pathname: string) {
  if (/^\/(instructor|media)(\/|$)/.test(pathname)) return t('area.studio');
  if (/^\/admin(\/|$)/.test(pathname)) return t('area.admin');
  if (/^\/(payments|notifications|profile|security|support)(\/|$)/.test(pathname))
    return t('area.account');
  return titleFor(pathname);
}

export type AdminScope = 'FULL' | 'MODERATION' | 'SUPPORT';
const adminPages: { to: string; label: MessageKey; scopes: AdminScope[] }[] = [
  { to: '/admin', label: 'route.adminOverview', scopes: ['FULL'] },
  { to: '/admin/courses', label: 'route.adminCourses', scopes: ['FULL', 'MODERATION'] },
  { to: '/admin/users', label: 'route.adminUsers', scopes: ['FULL'] },
  { to: '/admin/enrollments', label: 'route.adminEnrollments', scopes: ['FULL', 'SUPPORT'] },
  { to: '/admin/categories', label: 'route.adminCategories', scopes: ['FULL', 'MODERATION'] },
  { to: '/admin/support', label: 'route.adminSupport', scopes: ['FULL', 'SUPPORT'] },
  { to: '/admin/operations', label: 'route.adminOperations', scopes: ['FULL', 'SUPPORT'] },
  { to: '/admin/audit', label: 'route.adminAudit', scopes: ['FULL'] },
];

/**
 * Administration pages an administrator can open with their scope. The sidebar and the in-page
 * admin tabs both read this list so they cannot drift apart.
 */
export function adminLinksFor(scope: AdminScope = 'FULL') {
  return adminPages
    .filter((page) => page.scopes.includes(scope))
    .map((page) => ({ to: page.to, label: t(page.label) }));
}
