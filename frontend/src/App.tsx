import {
  Component,
  lazy,
  Suspense,
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { Link, NavLink, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import {
  ArrowUpRight,
  Award,
  ClipboardCheck,
  ClipboardList,
  Inbox,
  History,
  Tags,
  Users,
  type LucideIcon,
  Bell,
  BookOpen,
  CalendarDays,
  ChevronRight,
  Compass,
  CreditCard,
  GraduationCap,
  Heart,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Menu,
  PanelTop,
  Search,
  Settings,
  Shield,
  ShieldCheck,
  Trophy,
  Upload,
  X,
} from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from './auth';
import { api, roleLabels } from './api';
import { t } from './i18n';
import { adminLinksFor, breadcrumbFor, titleFor } from './routeMeta';
import { Avatar, Empty, ErrorBox, Loading } from './ui';
import { DisplaySettings } from './preferences';
import type { Role, User } from './types';
import { AuthPage, VerifyEmail, RecoverPassword } from './pages/Auth';
import { Catalog, Dashboard, InstructorCourses } from './pages/Catalog';
const CourseDetail = lazy(() => import('./pages/CourseDetail'));
const MyLearning = lazy(() => import('./pages/Learning').then((m) => ({ default: m.MyLearning })));
const Learning = lazy(() => import('./pages/Learning').then((m) => ({ default: m.Learning })));
const Certificates = lazy(() =>
  import('./pages/Learning').then((m) => ({ default: m.Certificates })),
);
const Editor = lazy(() => import('./pages/Instructor').then((m) => ({ default: m.Editor })));
const Instructor = lazy(() =>
  import('./pages/Instructor').then((m) => ({ default: m.Instructor })),
);
const MediaLibrary = lazy(() =>
  import('./pages/Instructor').then((m) => ({ default: m.MediaLibrary })),
);
const AdminUsers = lazy(() => import('./pages/Account').then((m) => ({ default: m.AdminUsers })));
const AdminDashboard = lazy(() =>
  import('./pages/Admin').then((m) => ({ default: m.AdminDashboard })),
);
const AdminCourses = lazy(() => import('./pages/Admin').then((m) => ({ default: m.AdminCourses })));
const AdminCategories = lazy(() =>
  import('./pages/Admin').then((m) => ({ default: m.AdminCategories })),
);
const AdminEnrollments = lazy(() =>
  import('./pages/Admin').then((m) => ({ default: m.AdminEnrollments })),
);
const AdminAudit = lazy(() => import('./pages/Admin').then((m) => ({ default: m.AdminAudit })));
const Notifications = lazy(() => import('./pages/Notifications'));
const Payments = lazy(() => import('./pages/Account').then((m) => ({ default: m.Payments })));
const Profile = lazy(() => import('./pages/Account').then((m) => ({ default: m.Profile })));
const Checkout = lazy(() => import('./pages/Checkout'));

const Security = lazy(() => import('./pages/Security'));
const Support = lazy(() => import('./pages/Support'));
const Operations = lazy(() => import('./pages/Support').then((m) => ({ default: m.Operations })));
const StudyPlan = lazy(() => import('./pages/Platform').then((m) => ({ default: m.StudyPlan })));
const Achievements = lazy(() => import('./pages/Achievements'));
const Grades = lazy(() => import('./pages/Assessments').then((m) => ({ default: m.Grades })));
const GradingQueue = lazy(() =>
  import('./pages/Assessments').then((m) => ({ default: m.GradingQueue })),
);
const Wishlist = lazy(() => import('./pages/Platform').then((m) => ({ default: m.Wishlist })));
/**
 * Catches render errors. With a `resetKey` (the current path) the boundary clears itself after
 * navigation, so one broken page does not lock the whole application until a reload.
 */
class Boundary extends Component<
  { children: ReactNode; resetKey?: string },
  { error: Error | null; key?: string }
> {
  state: { error: Error | null; key?: string } = { error: null, key: this.props.resetKey };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  static getDerivedStateFromProps(
    props: { resetKey?: string },
    state: { error: Error | null; key?: string },
  ) {
    return props.resetKey !== state.key ? { error: null, key: props.resetKey } : null;
  }
  render() {
    return this.state.error ? (
      <div className="fatal">
        <ErrorBox error={new Error(t('common.pageBroken'))} />
        <button className="button primary" onClick={() => window.location.reload()}>
          {t('common.reload')}
        </button>
      </div>
    ) : (
      this.props.children
    );
  }
}
function Guard({ roles }: { roles?: Role[] }) {
  const { session } = useAuth();
  const location = useLocation();
  if (!session)
    return <Navigate to="/login" state={{ from: location.pathname + location.search }} replace />;
  if (roles && !roles.includes(session.user.role))
    return (
      <Empty heading="h1" title={t('common.noAccessTitle')} text={t('common.noAccessText')}>
        <Link className="button primary" to="/">
          {t('common.backHome')}
        </Link>
      </Empty>
    );
  return <Outlet />;
}
type NavGroup = {
  label: string;
  name: string;
  links: { to: string; label: string; icon: LucideIcon }[];
};
const adminIcons: Record<string, LucideIcon> = {
  '/admin': LayoutDashboard,
  '/admin/courses': ClipboardCheck,
  '/admin/users': Users,
  '/admin/enrollments': BookOpen,
  '/admin/categories': Tags,
  '/admin/support': LifeBuoy,
  '/admin/operations': Settings,
  '/admin/audit': History,
};
/**
 * Sidebar groups for the signed-in role. Each role sees its own work first: administrators their
 * moderation queues, instructors their studio, students their learning. Pages that do not apply to
 * a role (for example a study plan for an administrator) are not shown.
 */
function navigationFor(user?: User): NavGroup[] {
  const discover = { to: '/catalog', label: t('route.catalog'), icon: Compass };
  if (!user)
    return [
      {
        label: t('shell.discoverSection'),
        name: t('shell.mainMenu'),
        links: [
          discover,
          { to: '/certificates', label: t('shell.verifyCertificate'), icon: Award },
        ],
      },
    ];
  const account: NavGroup = {
    label: t('shell.accountSection'),
    name: t('shell.accountMenu'),
    links: [
      { to: '/notifications', label: t('route.notifications'), icon: Bell },
      { to: '/profile', label: t('route.profile'), icon: Settings },
      { to: '/security', label: t('route.security'), icon: Shield },
      { to: '/payments', label: t('route.payments'), icon: CreditCard },
      { to: '/support', label: t('route.support'), icon: LifeBuoy },
    ],
  };
  const studio: NavGroup = {
    label: t('shell.studioSection'),
    name: t('shell.studioMenu'),
    links: [
      { to: '/instructor', label: t('route.myCourses'), icon: PanelTop },
      ...(user.role === 'INSTRUCTOR' || user.adminScope === 'FULL'
        ? [{ to: '/instructor/grading', label: t('route.grading'), icon: Inbox }]
        : []),
      { to: '/media', label: t('route.media'), icon: Upload },
    ],
  };
  if (user.role === 'ADMIN')
    return [
      {
        label: t('shell.adminSection'),
        name: t('shell.adminMenu'),
        links: adminLinksFor(user.adminScope).map((l) => ({
          ...l,
          icon: adminIcons[l.to] || ShieldCheck,
        })),
      },
      ...(user.adminScope !== 'SUPPORT' ? [studio] : []),
      { label: t('shell.platformSection'), name: t('shell.mainMenu'), links: [discover] },
      account,
    ];
  const learning: NavGroup = {
    label:
      user.role === 'INSTRUCTOR' ? t('shell.learningSectionShort') : t('shell.learningSection'),
    name: t('shell.mainMenu'),
    links: [
      ...(user.role === 'STUDENT'
        ? [{ to: '/', label: t('route.overview'), icon: LayoutDashboard }]
        : []),
      { to: '/my-learning', label: t('route.myLearning'), icon: BookOpen },
      ...(user.role === 'STUDENT'
        ? [{ to: '/grades', label: t('route.grades'), icon: ClipboardList }]
        : []),
      { to: '/study-plan', label: t('route.studyPlan'), icon: CalendarDays },
      { to: '/achievements', label: t('route.achievements'), icon: Trophy },
      discover,
      { to: '/wishlist', label: t('route.wishlist'), icon: Heart },
      { to: '/certificates', label: t('route.certificates'), icon: Award },
    ],
  };
  return user.role === 'INSTRUCTOR' ? [studio, learning, account] : [learning, account];
}
/**
 * Bell with the real unread count from the inbox. One small request a minute (and on focus);
 * the count is shared with the notifications page through the query cache.
 */
function NotificationBell() {
  const unread = useQuery({
    queryKey: ['inbox', 'unread-count'],
    queryFn: ({ signal }) =>
      api<{ unread: number }>('/notifications/inbox/unread-count', { signal }),
    refetchInterval: 60_000,
    staleTime: 30_000,
  });
  const count = unread.data?.unread ?? 0;
  return (
    <Link
      className="icon-button bell"
      to="/notifications"
      aria-label={count ? t('shell.notificationsUnread', { n: count }) : t('shell.notifications')}
    >
      <Bell size={20} />
      {count > 0 && (
        <span className="bell-count" aria-hidden="true">
          {count > 99 ? '99+' : count}
        </span>
      )}
    </Link>
  );
}
function Layout() {
  const { session, signOut } = useAuth();
  const [open, setOpen] = useState(false);
  const location = useLocation();
  useEffect(() => {
    setOpen(false);
    window.scrollTo(0, 0);
    document.title = `${titleFor(location.pathname)} · ${t('shell.brandName')}`;
  }, [location.pathname]);
  const user = session?.user;
  const groups = navigationFor(user);
  return (
    <div className="app-shell">
      {open && (
        <button
          className="sidebar-overlay"
          aria-label={t('shell.closeMenu')}
          onClick={() => setOpen(false)}
        />
      )}
      <aside className={`sidebar ${open ? 'open' : ''}`}>
        <Link to="/" className="brand">
          <span className="brand-mark">
            <GraduationCap size={25} />
          </span>
          ileri<span className="brand-dot">.</span>
        </Link>
        {groups.map((group) => (
          <div key={group.label}>
            <div className="sidebar-label">{group.label}</div>
            <nav aria-label={group.name}>
              {group.links.map(({ to, label, icon: Icon }) => (
                <NavLink
                  end={to === '/' || to === '/admin' || to === '/instructor'}
                  key={to}
                  to={to}
                  className="nav-link"
                >
                  <Icon size={20} />
                  <span>{label}</span>
                </NavLink>
              ))}
            </nav>
          </div>
        ))}
        <div className="sidebar-bottom">
          <DisplaySettings />
          <div className="sidebar-footer">
            {t('shell.brandName')} <span>© {new Date().getFullYear()}</span>
          </div>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <div className="topbar-start">
            <button
              className="icon-button mobile-menu"
              onClick={() => setOpen(!open)}
              aria-label={open ? t('shell.closeMenu') : t('shell.openMenu')}
            >
              {open ? <X /> : <Menu />}
            </button>
            <span className="breadcrumb">
              {t('shell.brandName')} <ChevronRight size={14} />
              <b>{breadcrumbFor(location.pathname)}</b>
            </span>
          </div>
          <div className="topbar-actions">
            <Link className="icon-button" to="/catalog" aria-label={t('shell.searchCourses')}>
              <Search size={20} />
            </Link>
            {user ? (
              <>
                <NotificationBell />
                <span className="topbar-divider" />
                <Link className="user-menu" to="/profile">
                  <Avatar name={`${user.firstName} ${user.lastName}`} src={user.avatarUrl} />
                  <span>
                    <b>
                      {user.firstName} {user.lastName}
                    </b>
                    <small>{roleLabels[user.role]}</small>
                  </span>
                </Link>
                <button
                  className="icon-button"
                  onClick={() => signOut()}
                  aria-label={t('shell.signOut')}
                >
                  <LogOut size={18} />
                </button>
              </>
            ) : (
              <>
                <Link className="text-button" to="/login">
                  {t('shell.signIn')}
                </Link>
                <Link className="button primary small" to="/register">
                  {t('shell.joinFree')} <ArrowUpRight size={15} />
                </Link>
              </>
            )}
          </div>
        </header>
        <main id="main" className="page-content">
          <OfflineNotice />
          {user && !user.emailVerified && (
            <div className="notice warning">{t('shell.verifyEmailNotice')}</div>
          )}
          <Boundary resetKey={location.pathname}>
            <Suspense fallback={<Loading />}>
              <Outlet />
            </Suspense>
          </Boundary>
        </main>
        <footer className="main-footer">
          <span>{t('shell.footerMotto')}</span>
          <Link to="/certificates">
            {t('shell.verifyCertificate')} <ArrowUpRight size={14} />
          </Link>
        </footer>
      </div>
    </div>
  );
}
function subscribeOnline(listener: () => void) {
  window.addEventListener('online', listener);
  window.addEventListener('offline', listener);
  return () => {
    window.removeEventListener('online', listener);
    window.removeEventListener('offline', listener);
  };
}
/** Says plainly that the connection is gone, instead of letting requests fail one by one. */
function OfflineNotice() {
  const online = useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true,
  );
  if (online) return null;
  return (
    <div className="notice warning" role="alert">
      {t('shell.offline')}
    </div>
  );
}
export default function App() {
  return (
    <Boundary>
      <a className="skip-link" href="#main">
        {t('common.skipToContent')}
      </a>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Dashboard />} />
          <Route path="catalog" element={<Catalog />} />
          <Route path="courses/:courseId" element={<CourseDetail />} />
          <Route path="instructors/:instructorId" element={<InstructorCourses />} />
          <Route path="login" element={<AuthPage />} />
          <Route path="register" element={<AuthPage register />} />
          <Route path="forgot-password" element={<RecoverPassword />} />
          <Route path="reset-password" element={<RecoverPassword reset />} />
          <Route path="verify-email" element={<VerifyEmail />} />
          <Route path="certificates" element={<Certificates />} />
          <Route path="certificates/verify/:code" element={<Certificates />} />
          <Route element={<Guard />}>
            <Route path="my-learning" element={<MyLearning />} />
            <Route path="learn/:enrollmentId" element={<Learning />} />
            <Route path="checkout/:courseId" element={<Checkout />} />
            <Route path="payments" element={<Payments />} />
            <Route path="notifications" element={<Notifications />} />
            <Route path="profile" element={<Profile />} />
            <Route path="security" element={<Security />} />
            <Route path="support" element={<Support />} />
            <Route path="study-plan" element={<StudyPlan />} />
            <Route path="achievements" element={<Achievements />} />
            <Route path="wishlist" element={<Wishlist />} />
            <Route path="grades" element={<Grades />} />
          </Route>
          <Route element={<Guard roles={['INSTRUCTOR', 'ADMIN']} />}>
            <Route path="instructor" element={<Instructor />} />
            <Route path="instructor/new" element={<Editor />} />
            <Route path="instructor/grading" element={<GradingQueue />} />
            <Route path="instructor/:courseId" element={<Editor />} />
            <Route path="media" element={<MediaLibrary />} />
          </Route>
          <Route element={<Guard roles={['ADMIN']} />}>
            <Route path="admin" element={<AdminDashboard />} />
            <Route path="admin/users" element={<AdminUsers />} />
            <Route path="admin/courses" element={<AdminCourses />} />
            <Route path="admin/categories" element={<AdminCategories />} />
            <Route path="admin/enrollments" element={<AdminEnrollments />} />
            <Route path="admin/support" element={<Support admin />} />
            <Route path="admin/operations" element={<Operations />} />
            <Route path="admin/audit" element={<AdminAudit />} />
          </Route>
          <Route
            path="*"
            element={
              <Empty heading="h1" title={t('common.notFoundTitle')} text={t('common.notFoundText')}>
                <Link className="button primary" to="/">
                  {t('common.backHome')}
                </Link>
              </Empty>
            }
          />
        </Route>
      </Routes>
    </Boundary>
  );
}
