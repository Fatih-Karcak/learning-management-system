import { Component, lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import {
  ArrowUpRight,
  Award,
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
  Sprout,
  Trophy,
  Upload,
  X,
} from 'lucide-react';
import { useAuth } from './auth';
import { roleLabels } from './api';
import { t } from './i18n';
import { breadcrumbFor, titleFor } from './routeMeta';
import { Avatar, Empty, ErrorBox, Loading } from './ui';
import { DisplaySettings } from './preferences';
import type { Role } from './types';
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
const Notifications = lazy(() =>
  import('./pages/Account').then((m) => ({ default: m.Notifications })),
);
const Payments = lazy(() => import('./pages/Account').then((m) => ({ default: m.Payments })));
const Profile = lazy(() => import('./pages/Account').then((m) => ({ default: m.Profile })));
const Checkout = lazy(() => import('./pages/Checkout'));

const Security = lazy(() => import('./pages/Security'));
const Support = lazy(() => import('./pages/Support'));
const Operations = lazy(() => import('./pages/Support').then((m) => ({ default: m.Operations })));
const StudyPlan = lazy(() => import('./pages/Platform').then((m) => ({ default: m.StudyPlan })));
const Achievements = lazy(() => import('./pages/Achievements'));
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
  const teacher =
    user?.role === 'INSTRUCTOR' || (user?.role === 'ADMIN' && user.adminScope !== 'SUPPORT');
  const links = [
    ...(user
      ? [
          { to: '/', label: t('route.overview'), icon: LayoutDashboard },
          { to: '/my-learning', label: t('route.myLearning'), icon: BookOpen },
          { to: '/study-plan', label: t('route.studyPlan'), icon: CalendarDays },
          { to: '/achievements', label: t('route.achievements'), icon: Trophy },
          { to: '/wishlist', label: t('route.wishlist'), icon: Heart },
        ]
      : []),
    { to: '/catalog', label: t('route.catalog'), icon: Compass },
    { to: '/certificates', label: t('route.certificates'), icon: Award },
  ];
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
        {user?.role === 'ADMIN' && (
          <>
            <div className="sidebar-label">{t('shell.adminSection')}</div>
            <nav aria-label={t('shell.adminMenu')}>
              <NavLink className="nav-link" to="/admin">
                <ShieldCheck size={20} />
                {t('route.admin')}
              </NavLink>
            </nav>
          </>
        )}
        <div className="sidebar-label">{t('shell.learningSection')}</div>
        <nav aria-label={t('shell.mainMenu')}>
          {links.map(({ to, label, icon: Icon }) => (
            <NavLink
              end={to === '/'}
              key={to}
              to={to}
              className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
            >
              <Icon size={20} />
              <span>{label}</span>
              {to === '/catalog' && <span className="nav-new">{t('shell.discoverTag')}</span>}
            </NavLink>
          ))}
        </nav>
        {teacher && (
          <>
            <div className="sidebar-label">{t('shell.studioSection')}</div>
            <nav aria-label={t('shell.studioMenu')}>
              <NavLink className="nav-link" to="/instructor">
                <PanelTop size={20} />
                {t('route.myCourses')}
              </NavLink>
              <NavLink className="nav-link" to="/media">
                <Upload size={20} />
                {t('route.media')}
              </NavLink>
            </nav>
          </>
        )}
        {user && (
          <>
            <div className="sidebar-label">{t('shell.accountSection')}</div>
            <nav aria-label={t('shell.accountMenu')}>
              <NavLink className="nav-link" to="/payments">
                <CreditCard size={20} />
                {t('route.payments')}
              </NavLink>
              <NavLink className="nav-link" to="/notifications">
                <Bell size={20} />
                {t('route.notifications')}
              </NavLink>
              <NavLink className="nav-link" to="/profile">
                <Settings size={20} />
                {t('route.profile')}
              </NavLink>
              <NavLink className="nav-link" to="/security">
                <Shield size={20} />
                {t('route.security')}
              </NavLink>
              <NavLink className="nav-link" to="/support">
                <LifeBuoy size={20} />
                {t('route.support')}
              </NavLink>
            </nav>
          </>
        )}
        <div className="sidebar-bottom">
          <div className="sidebar-note">
            <Sprout size={26} />
            <strong className="pre-line">{t('shell.noteTitle')}</strong>
            <p>{t('shell.noteText')}</p>
            <Link to="/catalog">
              {t('shell.noteLink')} <ArrowUpRight size={16} />
            </Link>
          </div>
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
                <Link
                  className="icon-button"
                  to="/notifications"
                  aria-label={t('shell.notifications')}
                >
                  <Bell size={20} />
                </Link>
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
          </Route>
          <Route element={<Guard roles={['INSTRUCTOR', 'ADMIN']} />}>
            <Route path="instructor" element={<Instructor />} />
            <Route path="instructor/new" element={<Editor />} />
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
