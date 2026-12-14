import { Component, lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import {
  ArrowUpRight,
  Award,
  ClipboardCheck,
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
  Upload,
  X,
} from 'lucide-react';
import { useAuth } from './auth';
import { roleLabels } from './api';
import { adminLinksFor, breadcrumbFor, titleFor } from './routeMeta';
import { Avatar, Empty, ErrorBox, Loading } from './ui';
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
        <ErrorBox error={new Error('Sayfa gösterilemiyor. Lütfen sayfayı yenileyin.')} />
        <button className="button primary" onClick={() => window.location.reload()}>
          Sayfayı yenile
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
      <Empty
        heading="h1"
        title="Bu sayfaya erişiminiz yok"
        text="Hesabınızın erişebildiği sayfalara menüden ulaşabilirsiniz."
      >
        <Link className="button primary" to="/">
          Ana sayfaya dön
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
  const discover = { to: '/catalog', label: 'Kursları keşfet', icon: Compass };
  if (!user)
    return [
      {
        label: 'KEŞFET',
        name: 'Ana menü',
        links: [discover, { to: '/certificates', label: 'Sertifika doğrula', icon: Award }],
      },
    ];
  const account: NavGroup = {
    label: 'HESABIM',
    name: 'Hesap menüsü',
    links: [
      { to: '/notifications', label: 'Bildirimler', icon: Bell },
      { to: '/profile', label: 'Hesap ayarları', icon: Settings },
      { to: '/security', label: 'Güvenlik ve tercihler', icon: Shield },
      { to: '/payments', label: 'Ödemeler', icon: CreditCard },
      { to: '/support', label: 'Destek', icon: LifeBuoy },
    ],
  };
  const studio: NavGroup = {
    label: 'EĞİTMEN STÜDYOSU',
    name: 'Eğitmen menüsü',
    links: [
      { to: '/instructor', label: 'Kurslarım', icon: PanelTop },
      { to: '/media', label: 'Medya kitaplığı', icon: Upload },
    ],
  };
  if (user.role === 'ADMIN')
    return [
      {
        label: 'YÖNETİM',
        name: 'Yönetim menüsü',
        links: adminLinksFor(user.adminScope).map((l) => ({
          ...l,
          icon: adminIcons[l.to] || ShieldCheck,
        })),
      },
      ...(user.adminScope !== 'SUPPORT' ? [studio] : []),
      { label: 'PLATFORM', name: 'Ana menü', links: [discover] },
      account,
    ];
  const learning: NavGroup = {
    label: user.role === 'INSTRUCTOR' ? 'ÖĞRENME' : 'ÖĞRENME YOLCULUĞUN',
    name: 'Ana menü',
    links: [
      ...(user.role === 'STUDENT'
        ? [{ to: '/', label: 'Genel bakış', icon: LayoutDashboard }]
        : []),
      { to: '/my-learning', label: 'Öğrenim alanım', icon: BookOpen },
      { to: '/study-plan', label: 'Çalışma planım', icon: CalendarDays },
      discover,
      { to: '/wishlist', label: 'İstek listem', icon: Heart },
      { to: '/certificates', label: 'Sertifikalar', icon: Award },
    ],
  };
  return user.role === 'INSTRUCTOR' ? [studio, learning, account] : [learning, account];
}
function Layout() {
  const { session, signOut } = useAuth();
  const [open, setOpen] = useState(false);
  const location = useLocation();
  useEffect(() => {
    setOpen(false);
    window.scrollTo(0, 0);
    document.title = `${titleFor(location.pathname)} · İleri Akademi`;
  }, [location.pathname]);
  const user = session?.user;
  const groups = navigationFor(user);
  return (
    <div className="app-shell">
      {open && (
        <button
          className="sidebar-overlay"
          aria-label="Menüyü kapat"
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
          <div className="sidebar-footer">
            İleri Akademi <span>© {new Date().getFullYear()}</span>
          </div>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <div className="topbar-start">
            <button
              className="icon-button mobile-menu"
              onClick={() => setOpen(!open)}
              aria-label={open ? 'Menüyü kapat' : 'Menüyü aç'}
            >
              {open ? <X /> : <Menu />}
            </button>
            <span className="breadcrumb">
              İleri Akademi <ChevronRight size={14} />
              <b>{breadcrumbFor(location.pathname)}</b>
            </span>
          </div>
          <div className="topbar-actions">
            <Link className="icon-button" to="/catalog" aria-label="Kurs ara">
              <Search size={20} />
            </Link>
            {user ? (
              <>
                <Link className="icon-button" to="/notifications" aria-label="Bildirimler">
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
                <button className="icon-button" onClick={signOut} aria-label="Çıkış yap">
                  <LogOut size={18} />
                </button>
              </>
            ) : (
              <>
                <Link className="text-button" to="/login">
                  Giriş yap
                </Link>
                <Link className="button primary small" to="/register">
                  Ücretsiz katıl <ArrowUpRight size={15} />
                </Link>
              </>
            )}
          </div>
        </header>
        <main id="main" className="page-content">
          {user && !user.emailVerified && (
            <div className="notice warning">
              E-posta adresinizi doğrulamak için gelen kutunuzdaki bağlantıyı kullanın.
            </div>
          )}
          <Boundary resetKey={location.pathname}>
            <Suspense fallback={<Loading />}>
              <Outlet />
            </Suspense>
          </Boundary>
        </main>
        <footer className="main-footer">
          <span>Her gün bir adım ileri.</span>
          <Link to="/certificates">
            Sertifika doğrula <ArrowUpRight size={14} />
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
        İçeriğe geç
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
              <Empty
                heading="h1"
                title="Bu sayfa bulunamadı"
                text="Bağlantı değişmiş olabilir. Öğrenme yolculuğuna ana sayfadan devam edebilirsin."
              >
                <Link className="button primary" to="/">
                  Ana sayfaya dön
                </Link>
              </Empty>
            }
          />
        </Route>
      </Routes>
    </Boundary>
  );
}
