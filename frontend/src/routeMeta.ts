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
  [/^\/instructor\/new/, 'route.newCourse'],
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
