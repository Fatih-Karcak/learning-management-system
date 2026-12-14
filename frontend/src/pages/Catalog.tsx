import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  ArrowUpRight,
  Award,
  CalendarDays,
  Clock,
  Compass,
  Play,
  Search,
  TrendingUp,
} from 'lucide-react';
import { useAuth } from '../auth';
import { byRecentActivity } from '../learning';
import { api, date, levels } from '../api';
import type { Category, Course, Enrollment, Page } from '../types';
import { CourseCard, Empty, ErrorBox, Loading, PageTitle, Pagination } from '../ui';

export function InstructorCourses() {
  const { instructorId } = useParams();
  const [page, setPage] = useState(0);
  const courses = useQuery({
    queryKey: ['instructor-courses', instructorId, page],
    queryFn: () => api<Page<Course>>(`/courses/instructor/${instructorId}?page=${page}&size=9`),
  });
  return (
    <>
      <PageTitle
        eyebrow="BİLGİSİYLE İLHAM VERENLER"
        title={courses.data?.content[0]?.instructorName || 'Eğitmenin kursları'}
        description="Bu eğitmenin yayınladığı kursları keşfet."
      />
      {courses.isPending ? (
        <Loading />
      ) : courses.error ? (
        <ErrorBox error={courses.error} retry={() => void courses.refetch()} />
      ) : courses.data?.content.length ? (
        <>
          <div className="course-grid">
            {courses.data.content.map((c) => (
              <CourseCard key={c.id} course={c} />
            ))}
          </div>
          <Pagination page={page} pages={courses.data.totalPages} onChange={setPage} />
        </>
      ) : (
        <Empty
          title="Henüz yayınlanmış bir kurs yok"
          text="Eğitmen yeni bir kurs yayınladığında burada görünecek."
        />
      )}
    </>
  );
}
export function Dashboard() {
  const { session } = useAuth();
  if (session?.user.role === 'ADMIN') return <Navigate to="/admin" replace />;
  if (session?.user.role === 'INSTRUCTOR') return <Navigate to="/instructor" replace />;
  return session ? <StudentDashboard /> : <Welcome />;
}

/** Public landing page for visitors who are not signed in. */
function Welcome() {
  return (
    <>
      <section className="hero">
        <div className="hero-copy">
          <span className="hero-tag">
            <span /> KENDİ HIZINDA ÖĞREN
          </span>
          <h1>
            Bugün öğrendiğin,
            <br />
            yarınını <em>değiştirsin.</em>
          </h1>
          <p>
            Uzman eğitmenlerin kurslarına katıl, ilerlemeni takip et ve tamamladığın kurslar için
            doğrulanabilir sertifika al.
          </p>
          <div className="form-actions">
            <Link className="button lime" to="/catalog">
              Kursları keşfet <ArrowUpRight size={18} />
            </Link>
            <Link className="button ghost-light" to="/register">
              Ücretsiz hesap oluştur
            </Link>
          </div>
        </div>
      </section>
      <PopularCourses title="Öne çıkan kurslar" />
    </>
  );
}

type PlanTask = { id: string; title: string; due_date: string; done: boolean };

function StudentDashboard() {
  const { session } = useAuth();
  const enrollments = useQuery({
    queryKey: ['enrollments', 'dashboard'],
    queryFn: () => api<Page<Enrollment>>('/enrollments/my?size=100'),
  });
  const plan = useQuery({
    queryKey: ['study-plan'],
    queryFn: () =>
      api<{ weekMinutes: number; tasks: PlanTask[] }>('/enrollments/learning/dashboard'),
  });
  const prefs = useQuery({
    queryKey: ['preferences'],
    queryFn: () => api<{ weeklyTargetMinutes: number }>('/users/me/preferences'),
  });
  const items = enrollments.data?.content || [];
  const active = items.filter((e) => e.status === 'ACTIVE').sort(byRecentActivity);
  const completed = items.filter((e) => e.status === 'COMPLETED');
  const [current, ...others] = active;
  const today = new Date().toISOString().slice(0, 10);
  const upcoming = (plan.data?.tasks || []).filter((t) => !t.done).slice(0, 5);
  const target = prefs.data?.weeklyTargetMinutes || 60;
  const minutes = Math.round(plan.data?.weekMinutes || 0);
  return (
    <>
      <PageTitle
        title={`Merhaba, ${session!.user.firstName}`}
        description={
          enrollments.data
            ? active.length
              ? `${active.length} kursa devam ediyorsun${completed.length ? `, ${completed.length} kursu tamamladın` : ''}.`
              : completed.length
                ? `${completed.length} kursu tamamladın. Sıradaki konunu seçmeye ne dersin?`
                : 'Öğrenme yolculuğuna ilk kursunu seçerek başla.'
            : undefined
        }
      />
      {enrollments.error && (
        <ErrorBox error={enrollments.error} retry={() => void enrollments.refetch()} />
      )}
      {enrollments.isPending ? (
        <Loading />
      ) : current ? (
        <section className="resume-card" aria-labelledby="resume-title">
          <div className="resume-copy">
            <span className="eyebrow">KALDIĞIN YERDEN DEVAM ET</span>
            <h2 id="resume-title">{current.courseTitle}</h2>
            <p>
              {current.instructorName}
              {current.lastAccessedAt && <> · Son çalışma {relativeDay(current.lastAccessedAt)}</>}
            </p>
            <div className="resume-progress">
              <progress
                max="100"
                value={current.progressPercentage || 0}
                aria-label="Kurs ilerlemesi"
              />
              <span>
                <b>%{Math.round(current.progressPercentage || 0)}</b> · {current.completedLessons}/
                {current.totalLessons} ders
              </span>
            </div>
          </div>
          <Link className="button lime" to={`/learn/${current.id}`}>
            <Play size={17} /> Devam et
          </Link>
        </section>
      ) : (
        !enrollments.error && (
          <Empty
            title={completed.length ? 'Tüm kurslarını tamamladın' : 'Henüz bir kursa katılmadın'}
            text="Katalogdan ilgini çeken bir kurs seç; ilerlemen ve sıradaki dersin burada görünecek."
          >
            <Link className="button primary" to="/catalog">
              <Compass size={17} /> Kursları keşfet
            </Link>
          </Empty>
        )
      )}
      {!!items.length && (
        <div className="stats-grid three">
          <Link className="stat-card" to="/my-learning">
            <span className="stat-icon">
              <TrendingUp size={21} />
            </span>
            <div>
              <strong>{active.length}</strong>
              <p>Devam eden kurs</p>
            </div>
          </Link>
          <Link className="stat-card" to="/certificates">
            <span className="stat-icon">
              <Award size={21} />
            </span>
            <div>
              <strong>{completed.length}</strong>
              <p>Tamamlanan kurs ve sertifika</p>
            </div>
          </Link>
          <Link className="stat-card" to="/study-plan">
            <span className="stat-icon">
              <Clock size={21} />
            </span>
            <div>
              <strong>
                {plan.data ? minutes : '—'}
                <small> / {target} dk</small>
              </strong>
              <p>Bu haftaki video çalışman</p>
              <progress max={target} value={Math.min(minutes, target)} aria-hidden="true" />
            </div>
          </Link>
        </div>
      )}
      {!!items.length && (
        <div className="dashboard-columns">
          <section className="panel">
            <div className="section-heading compact">
              <h2>Devam eden kurslar</h2>
              <Link className="inline-link" to="/my-learning">
                Tümü <ArrowRight size={16} />
              </Link>
            </div>
            {others.length ? (
              <ul className="plain-list">
                {others.slice(0, 4).map((e) => (
                  <li key={e.id}>
                    <Link className="progress-row" to={`/learn/${e.id}`}>
                      <span>
                        <b>{e.courseTitle}</b>
                        <small>
                          {e.completedLessons}/{e.totalLessons} ders
                        </small>
                      </span>
                      <progress max="100" value={e.progressPercentage || 0} aria-hidden="true" />
                      <span className="progress-value">
                        %{Math.round(e.progressPercentage || 0)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted">
                {current
                  ? 'Şu anda yalnızca yukarıdaki kursa devam ediyorsun.'
                  : 'Devam eden kursun yok.'}
              </p>
            )}
          </section>
          <section className="panel">
            <div className="section-heading compact">
              <h2>Çalışma planın</h2>
              <Link className="inline-link" to="/study-plan">
                Planı düzenle <ArrowRight size={16} />
              </Link>
            </div>
            {plan.error ? (
              <ErrorBox error={plan.error} retry={() => void plan.refetch()} />
            ) : upcoming.length ? (
              <ul className="plain-list">
                {upcoming.map((t) => (
                  <li key={t.id} className="task-row">
                    <CalendarDays size={17} />
                    <span>{t.title}</span>
                    <small className={t.due_date < today ? 'overdue' : undefined}>
                      {t.due_date < today ? 'Gecikti · ' : t.due_date === today ? 'Bugün · ' : ''}
                      {date(t.due_date)}
                    </small>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted">
                Bekleyen çalışma hedefin yok. Düzenli çalışmak için haftana birkaç hedef ekle.
              </p>
            )}
          </section>
        </div>
      )}
      <PopularCourses
        title="Sıradaki konunu keşfet"
        exclude={new Set(items.map((e) => e.courseId))}
      />
    </>
  );
}

function relativeDay(value: string) {
  const days = Math.floor((Date.now() - new Date(value).getTime()) / 86_400_000);
  return days <= 0 ? 'bugün' : days === 1 ? 'dün' : `${days} gün önce`;
}

function PopularCourses({ title, exclude }: { title: string; exclude?: Set<string> }) {
  const courses = useQuery({
    queryKey: ['popular'],
    queryFn: () => api<Page<Course>>('/courses/popular?size=9'),
  });
  const list = (courses.data?.content || []).filter((c) => !exclude?.has(c.id)).slice(0, 3);
  if (courses.isSuccess && !list.length) return null;
  return (
    <section>
      <div className="section-heading">
        <h2>{title}</h2>
        <Link className="inline-link" to="/catalog">
          Tüm kurslar <ArrowRight size={17} />
        </Link>
      </div>
      {courses.isPending ? (
        <Loading />
      ) : courses.error ? (
        <ErrorBox error={courses.error} retry={() => void courses.refetch()} />
      ) : (
        <div className="course-grid">
          {list.map((course) => (
            <CourseCard key={course.id} course={course} />
          ))}
        </div>
      )}
    </section>
  );
}
export function Catalog() {
  const categories = useQuery({
    queryKey: ['categories'],
    queryFn: () => api<Category[]>('/courses/categories'),
  });
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState(params.get('q') || '');
  const q = params.get('q') || '';
  const category = params.get('category') || '';
  const sort = params.get('sort') || 'new';
  const page = Math.max(0, Number(params.get('page')) || 0);
  const level = params.get('level') || '',
    language = params.get('language') || '',
    free = params.get('free') === 'true',
    rating = params.get('rating') || '';
  const advanced = !!(level || language || free || rating || sort === 'rating');
  const filtered = !!(q || category || level || language || free || rating);
  const endpoint = advanced
    ? `/courses/discover?query=${encodeURIComponent(q)}${category ? `&category=${category}` : ''}${level ? `&level=${level}` : ''}${language ? `&language=${encodeURIComponent(language)}` : ''}${free ? '&free=true' : ''}${rating ? `&rating=${rating}` : ''}&order=${sort}`
    : q
      ? `/courses/search?query=${encodeURIComponent(q)}`
      : category
        ? `/courses/category/${encodeURIComponent(category)}?`
        : sort === 'popular'
          ? '/courses/popular?'
          : '/courses?';
  const courses = useQuery({
    queryKey: ['catalog', q, category, sort, page, level, language, free, rating],
    queryFn: () =>
      api<Page<Course>>(
        `${endpoint}${endpoint.endsWith('?') ? '' : '&'}page=${page}&size=9${sort === 'new' ? '&sort=createdAt,desc' : ''}`,
      ),
  });
  function update(key: string, value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key !== 'page') next.delete('page');

    setParams(next);
  }
  function search(e: FormEvent) {
    e.preventDefault();
    update('q', query);
  }
  return (
    <>
      <PageTitle
        eyebrow="MERAK ET. KEŞFET. ÖĞREN."
        title="Sırada ne öğrenmek var?"
        description="Yeni bir beceriye, yeni bir bakış açısına yer aç."
      />
      <div className="catalog-toolbar">
        <form className="search-form" onSubmit={search} role="search">
          <Search size={19} />
          <input
            aria-label="Kurs ara"
            type="search"
            placeholder="Öğrenmek istediğin konuyu ara…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <button className="button primary small">Ara</button>
        </form>
        <div className="filter-row">
          <select
            aria-label="Kategori"
            value={category}
            onChange={(e) => update('category', e.target.value)}
          >
            <option value="">Tüm kategoriler</option>
            {categories.data?.map((c) => (
              <option value={c.id} key={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <select
            aria-label="Seviye"
            value={level}
            onChange={(e) => update('level', e.target.value)}
          >
            <option value="">Tüm seviyeler</option>
            {Object.entries(levels).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
          <select
            aria-label="Dil"
            value={language}
            onChange={(e) => update('language', e.target.value)}
          >
            <option value="">Tüm diller</option>
            <option value="Türkçe">Türkçe</option>
            <option value="English">English</option>
          </select>
          <select
            aria-label="En az puan"
            value={rating}
            onChange={(e) => update('rating', e.target.value)}
          >
            <option value="">Tüm puanlar</option>
            <option value="4">4 ve üzeri</option>
            <option value="4.5">4,5 ve üzeri</option>
          </select>
          <label className="checkbox-field">
            <input
              type="checkbox"
              checked={free}
              onChange={(e) => update('free', e.target.checked ? 'true' : '')}
            />
            Yalnızca ücretsiz
          </label>
          <select
            aria-label="Kursları sırala"
            value={sort}
            onChange={(e) => update('sort', e.target.value)}
          >
            <option value="new">Sırala: En yeni</option>
            <option value="popular">Sırala: En popüler</option>
            <option value="rating">Sırala: En yüksek puan</option>
          </select>
        </div>
      </div>
      {categories.error && (
        <ErrorBox error={categories.error} retry={() => void categories.refetch()} />
      )}
      <div className="results-heading" aria-live="polite">
        <span>
          {courses.data ? `${courses.data.totalElements} kurs bulundu` : 'Kurslar'}
          {q && ` · “${q}”`}
        </span>
        {filtered && (
          <button
            className="text-button"
            onClick={() => {
              setParams({});
              setQuery('');
            }}
          >
            Filtreleri temizle
          </button>
        )}
      </div>
      {courses.isPending ? (
        <Loading />
      ) : courses.error ? (
        <ErrorBox error={courses.error} retry={() => void courses.refetch()} />
      ) : courses.data?.content.length ? (
        <>
          <div className="course-grid">
            {courses.data.content.map((course) => (
              <CourseCard key={course.id} course={course} />
            ))}
          </div>
          <Pagination
            page={page}
            pages={courses.data.totalPages}
            onChange={(p) => update('page', String(p))}
          />
        </>
      ) : (
        <Empty
          title="Henüz bir kurs bulunamadı"
          text={
            filtered
              ? 'Aramanı genişletmek için bazı filtreleri kaldırmayı dene.'
              : 'Yeni kurslar yayınlandığında burada görebilirsin.'
          }
        >
          {filtered && (
            <button
              className="button secondary"
              onClick={() => {
                setParams({});
                setQuery('');
              }}
            >
              Filtreleri temizle
            </button>
          )}
        </Empty>
      )}
    </>
  );
}
