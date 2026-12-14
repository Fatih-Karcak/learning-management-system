import {
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  CheckCircle2,
  ClipboardCheck,
  Compass,
  Download,
  FileText,
  ListChecks,
  Play,
  ShieldCheck,
  type LucideIcon,
} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import { api, body, date, lessonTypes, safeUrl } from '../api';
import { useAuth } from '../auth';
import type { Certificate, Course, Enrollment, Page, Progress, Material } from '../types';
import {
  Badge,
  Cover,
  Empty,
  ErrorBox,
  Field,
  Loading,
  PageTitle,
  Pagination,
  Submit,
} from '../ui';
import VideoPlayer from '../VideoPlayer';
import { byRecentActivity, nextLessonId } from '../learning';
import { LessonBookmarks, LessonMaterials, Announcements } from './Platform';
import { QuizLesson, AssignmentLesson, LessonNotes, CourseDiscussion } from './LearningFeatures';

const lessonIcons: Record<keyof typeof lessonTypes, LucideIcon> = {
  VIDEO: Play,
  ARTICLE: FileText,
  QUIZ: ListChecks,
  ASSIGNMENT: ClipboardCheck,
};

export function MyLearning() {
  const [page, setPage] = useState(0);
  const items = useQuery({
    queryKey: ['enrollments', 'all', page],
    queryFn: () =>
      api<Page<Enrollment>>(`/enrollments/my?page=${page}&size=100&sort=enrolledAt,desc`),
  });
  const all = items.data?.content || [];
  const groups = [
    {
      title: 'Devam eden kurslar',
      list: all.filter((e) => e.status === 'ACTIVE').sort(byRecentActivity),
    },
    {
      title: 'Tamamlanan kurslar',
      list: all
        .filter((e) => e.status === 'COMPLETED')
        .sort((a, b) => (b.completedAt || '').localeCompare(a.completedAt || '')),
    },
    {
      title: 'Erişimi kapalı kayıtlar',
      list: all.filter((e) => !['ACTIVE', 'COMPLETED'].includes(e.status)),
    },
  ].filter((g) => g.list.length);
  return (
    <>
      <PageTitle
        title="Öğrenim alanım"
        description="Katıldığın tüm kurslar, ilerlemen ve tamamladıkların."
      >
        <Link className="button secondary" to="/catalog">
          <Compass size={17} /> Yeni kurs bul
        </Link>
      </PageTitle>
      {items.isPending ? (
        <Loading />
      ) : items.error ? (
        <ErrorBox error={items.error} retry={() => void items.refetch()} />
      ) : groups.length ? (
        <>
          {groups.map((group) => (
            <section key={group.title} className="learning-group">
              <h2 className="group-title">
                {group.title} <span>{group.list.length}</span>
              </h2>
              <div className="course-grid">
                {group.list.map((e) => (
                  <EnrollmentCard key={e.id} enrollment={e} />
                ))}
              </div>
            </section>
          ))}
          <Pagination page={page} pages={items.data.totalPages} onChange={setPage} />
        </>
      ) : (
        <Empty
          title="İlk adımını atmaya hazır mısın?"
          text="Katıldığın kurslar burada görünecek. Seni heyecanlandıran bir konuyla başla."
        >
          <Link className="button primary" to="/catalog">
            Kursları keşfet <ArrowRight size={17} />
          </Link>
        </Empty>
      )}
    </>
  );
}
function EnrollmentCard({ enrollment: e }: { enrollment: Enrollment }) {
  const open = ['ACTIVE', 'COMPLETED'].includes(e.status);
  return (
    <article className="course-card">
      <Cover
        course={{ title: e.courseTitle, thumbnailUrl: e.courseThumbnailUrl, categoryName: '' }}
      />
      <div className="course-card-body">
        <Badge value={e.status} />
        <h3>{e.courseTitle}</h3>
        <p className="instructor">{e.instructorName}</p>
        <div className="learning-progress">
          <progress max="100" value={e.progressPercentage || 0} aria-label="Kurs ilerlemesi" />
          <small>
            {e.completedLessons} / {e.totalLessons} ders{' '}
            <b>%{Math.round(e.progressPercentage || 0)}</b>
          </small>
        </div>
        {open ? (
          <div className="card-actions">
            <Link
              className={`button ${e.status === 'ACTIVE' ? 'primary' : 'secondary'}`}
              to={`/learn/${e.id}`}
            >
              {e.status === 'COMPLETED'
                ? 'Kursu gözden geçir'
                : e.completedLessons
                  ? 'Devam et'
                  : 'Başla'}{' '}
              <ArrowRight size={16} />
            </Link>
            {e.status === 'COMPLETED' && (
              <Link className="button secondary" to={`/certificates?enrollment=${e.id}`}>
                <Award size={16} /> Sertifika
              </Link>
            )}
          </div>
        ) : (
          <p className="muted">
            Bu kayda şu anda erişilemiyor. Ayrıntılar için <Link to="/payments">ödemelerini</Link>{' '}
            veya <Link to="/support">destek</Link> sayfasını kontrol et.
          </p>
        )}
      </div>
    </article>
  );
}
export function Learning() {
  const { enrollmentId } = useParams();
  const [params, setParams] = useSearchParams();
  const client = useQueryClient();
  const [position, setPosition] = useState(0);
  const [seekTo, setSeekTo] = useState<{ seconds: number; nonce: number }>();
  const [playbackError, setPlaybackError] = useState<unknown>();
  const playbackQueue = useRef<Promise<unknown>>(Promise.resolve());
  const enrollment = useQuery({
    queryKey: ['enrollment', enrollmentId],
    queryFn: () => api<Enrollment>(`/enrollments/${enrollmentId}`),
    refetchInterval: 15000,
  });
  const course = useQuery({
    queryKey: ['course', enrollment.data?.courseId],
    queryFn: () => api<Course>(`/courses/${enrollment.data!.courseId}`),
    enabled: !!enrollment.data,
  });
  const progress = useQuery({
    queryKey: ['progress', enrollmentId],
    queryFn: () => api<Progress[]>(`/progress/${enrollmentId}`),
    refetchInterval: 15000,
  });
  const lessons =
    course.data?.sections?.flatMap((s) =>
      (s.lessons || []).map((l) => ({ ...l, sectionId: s.id, sectionTitle: s.title })),
    ) || [];
  const nextLesson = lessons.find(
    (l) =>
      l.id ===
      nextLessonId(
        lessons.map((x) => x.id),
        progress.data || [],
      ),
  );
  const lesson = lessons.find((l) => l.id === params.get('lesson')) || nextLesson;
  useEffect(() => {
    if (!params.get('lesson') && lesson && course.data && progress.data)
      setParams({ lesson: lesson.id }, { replace: true });
  }, [params, lesson, course.data, progress.data, setParams]);
  const current = progress.data?.find((p) => p.lessonId === lesson?.id);
  const lessonIndex = lesson ? lessons.findIndex((l) => l.id === lesson.id) : -1;
  const lessonTop = useRef<HTMLElement>(null);
  const openLesson = (id: string) => {
    setParams({ lesson: id });
    // Bring the new lesson into view; otherwise the student stays at the bottom of the old one.
    lessonTop.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const materials = useQuery({
    queryKey: ['materials', enrollment.data?.courseId, lesson?.id],
    queryFn: () =>
      api<Material[]>(`/courses/${enrollment.data!.courseId}/lessons/${lesson!.id}/materials`),
    enabled: !!lesson && !!enrollment.data,
  });

  useEffect(() => {
    setPosition(0);
    setSeekTo(undefined);
    setPlaybackError(null);
  }, [lesson?.id]);
  const refreshProgress = () => {
    void client.invalidateQueries({ queryKey: ['progress', enrollmentId] });
    void client.invalidateQueries({ queryKey: ['enrollment', enrollmentId] });
    void client.invalidateQueries({ queryKey: ['enrollments'] });
  };
  const update = useMutation({
    mutationFn: ({
      lessonId,
      sectionId,
      watchedSeconds,
      completed,
    }: {
      lessonId: string;
      sectionId: string;
      watchedSeconds?: number;
      completed?: boolean;
    }) =>
      api<Progress>(`/progress/${enrollmentId}/lesson/${lessonId}`, {
        method: 'PUT',
        body: body({ sectionId, watchedSeconds, completed }),
      }),
    onSuccess: (_saved, input) => {
      refreshProgress();
      const index = lessons.findIndex((l) => l.id === input.lessonId);
      if (input.completed && index >= 0 && index + 1 < lessons.length)
        openLesson(lessons[index + 1].id);
    },
  });
  if (enrollment.error || course.error || progress.error)
    return (
      <ErrorBox
        error={enrollment.error || course.error || progress.error}
        retry={() => {
          void enrollment.refetch();
          void course.refetch();
          void progress.refetch();
        }}
      />
    );
  if (enrollment.isPending || course.isPending || progress.isPending) return <Loading />;
  const e = enrollment.data!;
  if (!['ACTIVE', 'COMPLETED'].includes(e.status))
    return (
      <Empty
        title="Bu kurs kaydı aktif değil"
        text="Ödeme veya iade durumunu hesabından kontrol edebilirsin."
      >
        <Link to="/payments" className="button primary">
          Ödemelerim
        </Link>
      </Empty>
    );
  return (
    <>
      <Link className="back-link" to="/my-learning">
        <ArrowLeft size={16} /> Öğrenim alanım
      </Link>
      <PageTitle title={e.courseTitle} description={`Eğitmen: ${e.instructorName}`}>
        <div className="course-completion">
          <strong>%{Math.round(e.progressPercentage || 0)}</strong>
          <span>
            {e.completedLessons}/{e.totalLessons} ders
          </span>
          <progress value={e.progressPercentage || 0} max="100" />
        </div>
      </PageTitle>
      {e.status === 'COMPLETED' && (
        <div className="notice success" role="status">
          <Award size={19} />
          <span>
            Bu kursu tamamladın.{' '}
            <Link to={`/certificates?enrollment=${e.id}`}>Sertifikanı görüntüle</Link> veya{' '}
            <Link to={`/courses/${e.courseId}`}>kursu değerlendir</Link>.
          </span>
        </div>
      )}
      <div className="learning-layout">
        <section className="lesson-content panel" ref={lessonTop}>
          {lesson ? (
            <>
              <div className="lesson-heading">
                <span className="eyebrow">
                  {lesson.sectionTitle} · {lessonTypes[lesson.type]}
                </span>
                <h2>{lesson.title}</h2>
              </div>
              {lesson.videoUrl && (
                <VideoPlayer
                  key={lesson.id}
                  src={lesson.videoUrl}
                  initialTime={
                    Number(params.get('time')) ||
                    current?.positionSeconds ||
                    current?.watchedSeconds ||
                    0
                  }
                  captions={materials.data?.filter((m) => m.type === 'SUBTITLE')}
                  seekTo={seekTo}
                  onPosition={setPosition}
                  onPlayback={(seconds, playing) => {
                    const path = `/progress/${enrollmentId}/lesson/${lesson.id}/playback`;
                    const data = { sectionId: lesson.sectionId, positionSeconds: seconds, playing };
                    playbackQueue.current = playbackQueue.current
                      .catch(() => {})
                      .then(async () => {
                        const saved = await api<Progress>(path, {
                          method: 'POST',
                          body: body(data),
                          keepalive: true,
                        });
                        setPlaybackError(null);
                        client.setQueryData<Progress[]>(['progress', enrollmentId], (old) => [
                          ...(old || []).filter((p) => p.lessonId !== saved.lessonId),
                          saved,
                        ]);
                        if (saved.status === 'COMPLETED') refreshProgress();
                      })
                      .catch((error) => setPlaybackError(error));
                  }}
                />
              )}
              {lesson.type === 'VIDEO' && !lesson.videoUrl && (
                <p role="status" className="notice">
                  Bu derse henüz video bağlanmamış. Eğitmenin videoyu derse eklemesi gerekiyor.
                </p>
              )}
              <div className="prose">
                <ReactMarkdown>
                  {lesson.content || (lesson.videoUrl ? '' : 'Bu derse henüz içerik eklenmemiş.')}
                </ReactMarkdown>
              </div>
              {!!playbackError && <ErrorBox error={playbackError} />}
              {lesson.type === 'QUIZ' && (
                <QuizLesson
                  key={lesson.id}
                  courseId={e.courseId}
                  lessonId={lesson.id}
                  enrollmentId={e.id}
                  onCompleted={refreshProgress}
                />
              )}
              {lesson.type === 'ASSIGNMENT' && (
                <AssignmentLesson
                  key={lesson.id}
                  courseId={e.courseId}
                  lessonId={lesson.id}
                  enrollmentId={e.id}
                  onCompleted={refreshProgress}
                />
              )}
              {update.error && <ErrorBox error={update.error} />}
              <div className="lesson-footer">
                {current?.status === 'COMPLETED' ? (
                  <span className="success-text">
                    <CheckCircle2 size={18} /> Ders tamamlandı
                  </span>
                ) : lesson.type === 'ARTICLE' ? (
                  <button
                    className="button primary"
                    disabled={update.isPending || e.status !== 'ACTIVE'}
                    onClick={() =>
                      update.mutate({
                        lessonId: lesson.id,
                        sectionId: lesson.sectionId,
                        completed: true,
                      })
                    }
                  >
                    {lessonIndex + 1 < lessons.length
                      ? 'Tamamla ve sonraki derse geç'
                      : 'Okudum, tamamla'}{' '}
                    <CheckCircle2 size={17} />
                  </button>
                ) : (
                  <p className="muted">
                    {lesson.type === 'VIDEO'
                      ? 'İzleme konumun kaydedilir. Videonun %90’ı izlenince ders otomatik tamamlanır.'
                      : lesson.type === 'QUIZ'
                        ? 'Geçme puanına ulaştığında ders tamamlanır.'
                        : 'Ödevin eğitmen tarafından kabul edilince ders tamamlanır.'}
                  </p>
                )}
                <div className="lesson-pager">
                  {lessonIndex > 0 && (
                    <button
                      className="button secondary"
                      onClick={() => openLesson(lessons[lessonIndex - 1].id)}
                    >
                      <ArrowLeft size={16} /> Önceki ders
                    </button>
                  )}
                  {lessonIndex + 1 < lessons.length && (
                    <button
                      className={`button ${current?.status === 'COMPLETED' ? 'primary' : 'secondary'}`}
                      onClick={() => openLesson(lessons[lessonIndex + 1].id)}
                    >
                      Sonraki ders <ArrowRight size={16} />
                    </button>
                  )}
                </div>
              </div>
              <LessonTools
                key={`tools-${lesson.id}`}
                tabs={[
                  {
                    id: 'notes',
                    label: 'Notlarım',
                    content: (
                      <>
                        {lesson.type === 'VIDEO' && lesson.videoUrl && (
                          <LessonBookmarks
                            enrollmentId={e.id}
                            lessonId={lesson.id}
                            sectionId={lesson.sectionId}
                            position={position}
                            onSeek={(seconds) => setSeekTo({ seconds, nonce: Date.now() })}
                          />
                        )}
                        <LessonNotes
                          enrollmentId={e.id}
                          lessonId={lesson.id}
                          sectionId={lesson.sectionId}
                          position={lesson.videoUrl ? position : 0}
                          timestamped={!!lesson.videoUrl}
                          onSeek={(seconds) => setSeekTo({ seconds, nonce: Date.now() })}
                        />
                      </>
                    ),
                  },
                  {
                    id: 'resources',
                    label: 'Kaynaklar',
                    content: <LessonMaterials courseId={e.courseId} lessonId={lesson.id} />,
                  },
                  {
                    id: 'questions',
                    label: 'Soru-cevap',
                    content: (
                      <CourseDiscussion
                        courseId={e.courseId}
                        lessonId={lesson.id}
                        instructorId={course.data?.instructorId}
                      />
                    ),
                  },
                  {
                    id: 'announcements',
                    label: 'Duyurular',
                    content: <Announcements courseId={e.courseId} />,
                  },
                ]}
              />
            </>
          ) : (
            <Empty title="Dersler hazırlanıyor" text="Dersler eklendiğinde burada görünecek." />
          )}
        </section>
        <aside className="lesson-sidebar panel">
          <h3>Kurs içeriği</h3>
          {course.data?.sections?.map((section) => (
            <div className="lesson-group" key={section.id}>
              <h4>
                {section.title}
                <small>
                  {
                    (section.lessons || []).filter(
                      (l) =>
                        progress.data?.find((p) => p.lessonId === l.id)?.status === 'COMPLETED',
                    ).length
                  }
                  /{section.lessons?.length || 0}
                </small>
              </h4>
              {section.lessons?.map((l) => {
                const done =
                  progress.data?.find((p) => p.lessonId === l.id)?.status === 'COMPLETED';
                const Icon = done ? CheckCircle2 : lessonIcons[l.type] || Play;
                return (
                  <button
                    key={l.id}
                    className={`lesson-nav ${l.id === lesson?.id ? 'selected' : ''} ${done ? 'done' : ''}`}
                    aria-current={l.id === lesson?.id ? 'step' : undefined}
                    onClick={() => openLesson(l.id)}
                  >
                    <Icon size={17} aria-label={done ? 'Tamamlandı' : undefined} />
                    <span>
                      {l.title}
                      <small>
                        {lessonTypes[l.type]}
                        {l.durationSeconds ? ` · ${Math.ceil(l.durationSeconds / 60)} dk` : ''}
                      </small>
                    </span>
                  </button>
                );
              })}
            </div>
          ))}
        </aside>
      </div>
    </>
  );
}
type LessonTool = { id: string; label: string; content: ReactNode };
/**
 * Secondary lesson tools in tabs, so the lesson itself stays the focus of the page instead of
 * being followed by a long stack of forms.
 */
function LessonTools({ tabs }: { tabs: LessonTool[] }) {
  const [selected, setSelected] = useState(tabs[0].id);
  const id = useId();
  const move = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const delta = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!delta) return;
    const next = tabs[(index + delta + tabs.length) % tabs.length];
    setSelected(next.id);
    document.getElementById(`${id}-${next.id}-tab`)?.focus();
  };
  return (
    <div className="lesson-tools">
      <div className="tab-list" role="tablist" aria-label="Ders araçları">
        {tabs.map((tab, index) => (
          <button
            key={tab.id}
            id={`${id}-${tab.id}-tab`}
            role="tab"
            type="button"
            aria-selected={selected === tab.id}
            aria-controls={`${id}-${tab.id}`}
            tabIndex={selected === tab.id ? 0 : -1}
            onClick={() => setSelected(tab.id)}
            onKeyDown={(event) => move(event, index)}
          >
            {tab.label}
          </button>
        ))}
      </div>
      {tabs.map((tab) => (
        <div
          key={tab.id}
          id={`${id}-${tab.id}`}
          role="tabpanel"
          aria-labelledby={`${id}-${tab.id}-tab`}
          className="tab-panel"
          hidden={selected !== tab.id}
        >
          {selected === tab.id && tab.content}
        </div>
      ))}
    </div>
  );
}
function CertificateCard({ enrollmentId }: { enrollmentId: string }) {
  const cert = useQuery({
    queryKey: ['certificate', enrollmentId],
    queryFn: () => api<Certificate>(`/enrollments/${enrollmentId}/certificate`),
  });
  return (
    <div className="panel certificate-panel">
      {cert.isPending ? (
        <Loading />
      ) : cert.error ? (
        <ErrorBox error={cert.error} retry={() => void cert.refetch()} />
      ) : (
        cert.data && <CertificateView certificate={cert.data} />
      )}
    </div>
  );
}
function CertificateView({ certificate: c }: { certificate: Certificate }) {
  return (
    <>
      <div className="certificate-art">
        <Award size={52} />
        <span className="eyebrow">BAŞARI SERTİFİKASI</span>
        <h2>{c.courseTitle}</h2>
        <p>{c.studentName}</p>
        <small>
          {c.instructorName} · {date(c.issuedAt)}
        </small>
        <div className="certificate-code">{c.verificationCode}</div>
      </div>
      <div className="form-actions">
        {safeUrl(c.pdfUrl) && (
          <a
            href={safeUrl(c.pdfUrl)}
            className="button primary"
            target="_blank"
            rel="noopener noreferrer"
          >
            <Download size={17} /> PDF indir
          </a>
        )}
        <Link
          className="button secondary"
          to={`/certificates/verify/${encodeURIComponent(c.verificationCode)}`}
        >
          <ShieldCheck size={17} /> Doğrula
        </Link>
      </div>
    </>
  );
}
export function Certificates() {
  const { session } = useAuth();
  const { code } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [page, setPage] = useState(0);
  const enrollmentId = params.get('enrollment');
  const enrolled = useQuery({
    queryKey: ['cert-enrollments', page],
    queryFn: () => api<Page<Enrollment>>(`/enrollments/my?size=12&page=${page}`),
    enabled: !!session && !code && !enrollmentId,
  });
  const verified = useQuery({
    queryKey: ['verify-certificate', code],
    queryFn: () =>
      api<Certificate>(`/enrollments/certificates/verify/${encodeURIComponent(code!)}`),
    enabled: !!code,
    retry: false,
  });
  function verify(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    navigate(`/certificates/verify/${encodeURIComponent(String(f.get('code')).trim())}`);
  }
  return (
    <>
      <PageTitle
        eyebrow="EMEĞİNİN KARŞILIĞI"
        title="Öğrendiklerini görünür kıl."
        description="Başarılarını keşfet, sertifikanı indir veya bir sertifikayı doğrula."
      />
      {code ? (
        <section className="panel narrow">
          {verified.isPending ? (
            <Loading />
          ) : verified.error ? (
            <ErrorBox error={verified.error} />
          ) : (
            verified.data && (
              <>
                <div className="notice success">
                  <ShieldCheck size={20} /> Sertifika doğrulandı.
                </div>
                <CertificateView certificate={verified.data} />
              </>
            )
          )}
          <Link className="back-link" to="/certificates">
            <ArrowLeft size={16} /> Sertifikalara dön
          </Link>
        </section>
      ) : (
        <>
          {enrollmentId && session ? (
            <CertificateCard enrollmentId={enrollmentId} />
          ) : session ? (
            enrolled.isPending ? (
              <Loading />
            ) : enrolled.error ? (
              <ErrorBox error={enrolled.error} />
            ) : (
              <>
                <div className="certificate-grid">
                  {enrolled.data?.content
                    .filter((e) => e.status === 'COMPLETED')
                    .map((e) => (
                      <CertificateCard key={e.id} enrollmentId={e.id} />
                    ))}
                </div>
                {!enrolled.data?.content.some((e) => e.status === 'COMPLETED') && (
                  <Empty
                    title="Bir başarı hikâyesi yazılıyor."
                    text="Tamamladığın kursların sertifikaları burada yer alacak. Kaldığın yerden devam et."
                  >
                    <Link to="/my-learning" className="button primary">
                      Öğrenim alanına git
                    </Link>
                  </Empty>
                )}
                <Pagination page={page} pages={enrolled.data?.totalPages || 0} onChange={setPage} />
              </>
            )
          ) : null}
          <section className="panel verify-panel">
            <ShieldCheck size={32} />
            <div>
              <h2>Sertifika doğrula</h2>
              <p>Bir sertifikanın geçerliliğini doğrulama koduyla kontrol et.</p>
              <form onSubmit={verify}>
                <Field label="Doğrulama kodu">
                  <input name="code" required placeholder="Sertifikanın üzerindeki kod" />
                </Field>
                <Submit busy={false}>Sertifikayı doğrula</Submit>
              </form>
            </div>
          </section>
        </>
      )}
    </>
  );
}
