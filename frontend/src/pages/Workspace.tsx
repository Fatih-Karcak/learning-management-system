import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import ReactMarkdown from 'react-markdown';
import { api, body, dateTime, levels, lessonTypes } from '../api';
import { t } from '../i18n';
import { DeadlinesAndExtensions } from './Assessments';
import type { Course, Category, Lesson, Quiz, Media, Page, Material, Workspace } from '../types';
import { Badge, ErrorBox, Field, Loading, Modal, PageTitle, Success } from '../ui';
import VideoPlayer from '../VideoPlayer';
import { AssignmentGrading, CourseStudents, CourseDiscussion } from './LearningFeatures';
import { CourseAnalytics, Announcements } from './Platform';
import RichTextEditor from '../RichTextEditor';
import { duplicateLesson } from '../courseAuthoring';
import { useAuth } from '../auth';
import { CourseTeam } from './CourseAuthoring';
const blankQuiz = (): Quiz => ({ passingScore: 70, questions: [] });
const blankQuestion = () => ({
  id: crypto.randomUUID(),
  prompt: '',
  options: ['', ''],
  correctOption: 0,
  explanation: '',
});
export default function CourseWorkspace({
  courseId,
  review = false,
}: {
  courseId: string;
  review?: boolean;
}) {
  const client = useQueryClient();
  const { session } = useAuth();
  const query = useQuery({
    queryKey: ['workspace', courseId],
    queryFn: ({ signal }) => api<Workspace>(`/courses/${courseId}/workspace`, { signal }),
  });
  const live = useQuery({
    queryKey: ['course', courseId],
    queryFn: ({ signal }) => api<Course>(`/courses/${courseId}`, { signal }),
    enabled: !review,
  });
  const categories = useQuery({
    queryKey: ['categories'],
    queryFn: ({ signal }) => api<Category[]>('/courses/categories', { signal }),
  });
  const media = useQuery({
    queryKey: ['workspace-media', courseId],
    queryFn: ({ signal }) =>
      api<Page<Media>>(`/media/my?courseId=${courseId}&size=100&sort=createdAt,desc`, { signal }),
    enabled: !review,
    refetchInterval: (q) =>
      q.state.data?.content.some((m) => m.status === 'PROCESSING') ? 4000 : false,
  });
  const [workspace, setWorkspace] = useState<Workspace>();
  const [dirty, setDirty] = useState(false);
  const [preview, setPreview] = useState(false);
  const [selected, setSelected] = useState<string>();
  const [tool, setTool] = useState<string>();
  const [uploadError, setUploadError] = useState<unknown>();
  const [uploading, setUploading] = useState(false);
  useEffect(() => {
    if (query.data && !dirty) setWorkspace(structuredClone(query.data));
  }, [query.data, dirty]);
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (dirty) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty]);
  const path = `/courses/${courseId}/workspace`;
  const archive = useMutation({
    mutationFn: () => api(`/courses/${courseId}/archive`, { method: 'POST' }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['course', courseId] });
      void client.invalidateQueries({ queryKey: ['workspace', courseId] });
      void client.invalidateQueries({ queryKey: ['own-courses'] });
    },
  });
  const saveTemplate = useMutation({
    mutationFn: (name: string) =>
      api(`/courses/${courseId}/templates`, {
        method: 'POST',
        body: body({ name, revision: workspace!.revision }),
      }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['course-templates'] });
    },
  });
  const action = useMutation({
    mutationFn: async (kind: string) => {
      if (kind === 'save')
        return api<Workspace>(path, {
          method: 'PUT',
          body: body({ revision: workspace!.revision, document: workspace!.document }),
        });
      if (kind === 'submit')
        return api<Workspace>(`${path}/submit?revision=${workspace!.revision}`, { method: 'POST' });
      if (kind === 'withdraw') return api<Workspace>(`${path}/withdraw`, { method: 'POST' });
      const reason = kind === 'reject' ? window.prompt(t('workspace.rejectReason')) : null;
      if (kind === 'reject' && !reason) throw new Error(t('workspace.reasonRequired'));
      return api<Workspace>(
        `/courses/admin/${courseId}/workspace/decision?revision=${workspace!.revision}`,
        {
          method: 'POST',
          body: body({ action: kind === 'approve' ? 'APPROVE' : 'REJECT', reason }),
        },
      );
    },
    onSuccess: (w) => {
      setDirty(false);
      setWorkspace(structuredClone(w));
      client.setQueryData(['workspace', courseId], w);
      void client.invalidateQueries({ queryKey: ['own-courses'] });
      void client.invalidateQueries({ queryKey: ['workspace-queue'] });
      void client.invalidateQueries({ queryKey: ['course', courseId] });
    },
  });
  function change(update: (w: Workspace) => void) {
    setWorkspace((current) => {
      if (!current) return current;
      const next = structuredClone(current);
      update(next);
      return next;
    });
    setDirty(true);
    action.reset();
  }
  if (query.isPending || !workspace)
    return query.error ? <ErrorBox error={query.error} /> : <Loading />;
  const w = workspace,
    c = w.document.course;
  const canManage = session?.user.id === c.instructorId || session?.user.role === 'ADMIN';
  const locked = review || w.status === 'PENDING_REVIEW';
  const publishedLessonIds = new Set(
    live.data?.publishedAt ? live.data.sections?.flatMap((s) => s.lessons.map((l) => l.id)) : [],
  );
  const lessons = c.sections?.flatMap((s) => s.lessons) || [];
  const lesson = lessons.find((l) => l.id === selected);
  function editLesson(update: (l: Lesson) => void) {
    change((next) => {
      const l = next.document.course
        .sections!.flatMap((s) => s.lessons)
        .find((x) => x.id === selected);
      if (l) update(l);
    });
  }
  function moveSection(index: number, direction: number) {
    change((next) => {
      const rows = next.document.course.sections!;
      const destination = index + direction;
      if (destination >= 0 && destination < rows.length)
        [rows[index], rows[destination]] = [rows[destination], rows[index]];
    });
  }
  function moveLesson(sectionId: string, index: number, direction: number) {
    change((next) => {
      const rows = next.document.course.sections!.find((s) => s.id === sectionId)!.lessons;
      const dest = index + direction;
      if (dest >= 0 && dest < rows.length) [rows[index], rows[dest]] = [rows[dest], rows[index]];
    });
  }
  function setQuiz(update: (q: Quiz) => void) {
    change((next) => {
      const q = next.document.quizzes[selected!] || blankQuiz();
      update(q);
      next.document.quizzes[selected!] = q;
    });
  }
  async function uploadMaterial(file: File, type: 'RESOURCE' | 'SUBTITLE') {
    setUploading(true);
    setUploadError(null);
    try {
      const form = new FormData();
      form.set('file', file);
      form.set('courseId', courseId);
      form.set('purpose', 'MATERIAL');
      const result = await api<{ name: string; url: string }>('/media/resources', {
        method: 'POST',
        body: form,
      });
      change((next) => {
        const rows = next.document.materials[selected!] || [];
        rows.push({
          title: result.name,
          url: result.url,
          type,
          language: type === 'SUBTITLE' ? 'tr' : undefined,
        });
        next.document.materials[selected!] = rows;
      });
    } catch (e) {
      setUploadError(e);
    } finally {
      setUploading(false);
    }
  }
  return (
    <>
      <Link className="back-link" to={review ? '/admin/courses' : '/instructor'}>
        ← {review ? t('workspace.reviews') : t('route.myCourses')}
      </Link>
      <PageTitle
        eyebrow={review ? t('workspace.reviewEyebrow') : t('studio.eyebrow')}
        title={c.title}
        description={t('workspace.publishDescription')}
      />
      <div className="panel workspace-toolbar">
        <Badge value={w.status} />
        <span>
          {t('workspace.revision', { n: w.revision })}
          {dirty ? ` · ${t('workspace.unsaved')}` : ''}
        </span>
        <div className="form-actions">
          <button className="button secondary" onClick={() => setPreview(!preview)}>
            {preview ? t('workspace.backToEdit') : t('workspace.preview')}
          </button>
          {!review && !locked && (
            <>
              <button
                className="button primary"
                disabled={!dirty || action.isPending || uploading}
                onClick={() => action.mutate('save')}
              >
                {t('workspace.saveDraft')}
              </button>
              {canManage && (
                <button
                  className="button secondary"
                  disabled={dirty || w.revision === 0 || action.isPending || uploading}
                  onClick={() => action.mutate('submit')}
                >
                  {t('workspace.submit')}
                </button>
              )}
            </>
          )}
          {!review && canManage && locked && (
            <button
              className="button secondary"
              disabled={action.isPending}
              onClick={() => action.mutate('withdraw')}
            >
              {t('workspace.withdraw')}
            </button>
          )}
          {review && w.status === 'PENDING_REVIEW' && (
            <>
              <button
                className="button primary"
                disabled={action.isPending}
                onClick={() => action.mutate('approve')}
              >
                {t('workspace.approve')}
              </button>
              <button
                className="button secondary"
                disabled={action.isPending}
                onClick={() => action.mutate('reject')}
              >
                {t('workspace.requestChanges')}
              </button>
            </>
          )}
          {!review && (
            <button
              className="button secondary"
              disabled={dirty || saveTemplate.isPending}
              onClick={() => {
                const name = window.prompt(t('workspace.templateName'));
                if (name?.trim()) saveTemplate.mutate(name.trim());
              }}
            >
              {t('workspace.saveTemplate')}
            </button>
          )}
          {!review && canManage && live.data?.status !== 'ARCHIVED' && (
            <button
              className="text-button danger"
              disabled={dirty || archive.isPending}
              onClick={() => {
                if (window.confirm(t('workspace.archiveConfirm'))) archive.mutate();
              }}
            >
              {t('workspace.archive')}
            </button>
          )}
        </div>
      </div>
      {!review && !canManage && <p className="notice">{t('workspace.coInstructor')}</p>}
      {saveTemplate.error && <ErrorBox error={saveTemplate.error} />}
      {saveTemplate.isSuccess && <Success>{t('workspace.templateSaved')}</Success>}
      {archive.error && <ErrorBox error={archive.error} />}
      {archive.isSuccess && <Success>{t('workspace.archived')}</Success>}
      {w.feedback && (
        <p className="notice warning">{t('workspace.adminFeedback', { text: w.feedback })}</p>
      )}
      {action.error && <ErrorBox error={action.error} />}{' '}
      {action.isSuccess && <Success>{t('workspace.actionSaved')}</Success>}
      {!!w.checklist.length && (
        <details className="panel">
          <summary>{t('workspace.checklist', { n: w.checklist.length })}</summary>
          <ul>
            {w.checklist.map((i) => (
              <li key={i}>{i}</li>
            ))}
          </ul>
        </details>
      )}
      {preview ? (
        <section className="panel">
          <h2>{c.title}</h2>
          <ReactMarkdown>{c.description || ''}</ReactMarkdown>
          <h3>{t('workspace.outcomesPreview')}</h3>
          <ul>
            {c.outcomes?.map((o) => (
              <li key={o}>{o}</li>
            ))}
          </ul>
          {c.sections?.map((s) => (
            <div key={s.id}>
              <h3>{s.title}</h3>
              {s.lessons.map((l) => (
                <details key={l.id}>
                  <summary>
                    {l.title} · {lessonTypes[l.type]}
                  </summary>
                  {l.type === 'VIDEO' && l.videoUrl ? (
                    <VideoPlayer src={l.videoUrl} />
                  ) : (
                    <ReactMarkdown>{l.content || ''}</ReactMarkdown>
                  )}
                  {l.type === 'QUIZ' && (
                    <ol>
                      {w.document.quizzes[l.id]?.questions.map((q) => (
                        <li key={q.id}>
                          {q.prompt}
                          <ul>
                            {q.options.map((o, i) => (
                              <li key={i}>{o}</li>
                            ))}
                          </ul>
                        </li>
                      ))}
                    </ol>
                  )}
                </details>
              ))}
            </div>
          ))}
        </section>
      ) : (
        <>
          <fieldset className="panel workspace-fields" disabled={locked || action.isPending}>
            <legend>{t('workspace.courseInfo')}</legend>
            <Field label={t('workspace.courseTitle')}>
              <input
                value={c.title}
                maxLength={200}
                onChange={(e) =>
                  change((n) => {
                    n.document.course.title = e.target.value;
                  })
                }
              />
            </Field>
            <Field label={t('workspace.short')}>
              <textarea
                value={c.shortDescription || ''}
                maxLength={500}
                onChange={(e) =>
                  change((n) => {
                    n.document.course.shortDescription = e.target.value;
                  })
                }
              />
            </Field>
            <Field label={t('workspace.audience')}>
              <textarea
                value={c.targetAudience || ''}
                maxLength={2000}
                onChange={(e) =>
                  change((n) => {
                    n.document.course.targetAudience = e.target.value;
                  })
                }
              />
            </Field>
            <Field label={t('workspace.description')}>
              <RichTextEditor
                rows={6}
                value={c.description || ''}
                onChange={(value) =>
                  change((n) => {
                    n.document.course.description = value;
                  })
                }
              />
            </Field>
            <div className="form-grid">
              <Field label={t('workspace.category')}>
                <select
                  value={w.document.categoryId}
                  onChange={(e) =>
                    change((n) => {
                      n.document.categoryId = Number(e.target.value);
                    })
                  }
                >
                  {categories.data?.map((cat) => (
                    <option value={cat.id} key={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={t('workspace.level')}>
                <select
                  value={c.level}
                  onChange={(e) =>
                    change((n) => {
                      n.document.course.level = e.target.value as Course['level'];
                    })
                  }
                >
                  {Object.entries(levels).map(([v, label]) => (
                    <option key={v} value={v}>
                      {label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={t('workspace.language')}>
                <input
                  value={c.language || ''}
                  onChange={(e) =>
                    change((n) => {
                      n.document.course.language = e.target.value;
                    })
                  }
                />
              </Field>
              <Field label={t('workspace.price')}>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={c.price}
                  onChange={(e) =>
                    change((n) => {
                      n.document.course.price = Number(e.target.value);
                    })
                  }
                />
              </Field>
              <Field label={t('workspace.discount')}>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={c.discountPrice ?? ''}
                  onChange={(e) =>
                    change((n) => {
                      n.document.course.discountPrice =
                        e.target.value === '' ? null : Number(e.target.value);
                    })
                  }
                />
              </Field>
            </div>
            <Field label={t('workspace.thumbnail')}>
              <input
                value={c.thumbnailUrl || ''}
                onChange={(e) =>
                  change((n) => {
                    n.document.course.thumbnailUrl = e.target.value;
                  })
                }
              />
            </Field>
            <Field label={t('workspace.requirements')}>
              <textarea
                value={c.requirements?.join('\n') || ''}
                onChange={(e) =>
                  change((n) => {
                    n.document.course.requirements = e.target.value.split('\n');
                  })
                }
              />
            </Field>
            <Field label={t('workspace.outcomes')}>
              <textarea
                value={c.outcomes?.join('\n') || ''}
                onChange={(e) =>
                  change((n) => {
                    n.document.course.outcomes = e.target.value.split('\n');
                  })
                }
              />
            </Field>
          </fieldset>
          <section className="panel">
            <h2>{t('workspace.curriculum')}</h2>
            <p className="muted">{t('workspace.curriculumHelp')}</p>
            {c.sections?.map((s, si) => (
              <article key={s.id} className="editor-section">
                <div className="form-actions">
                  <input
                    aria-label={t('workspace.sectionTitleN', { n: si + 1 })}
                    disabled={locked}
                    value={s.title}
                    onChange={(e) =>
                      change((n) => {
                        n.document.course.sections![si].title = e.target.value;
                      })
                    }
                  />
                  <button
                    className="button secondary small"
                    disabled={locked || si === 0}
                    aria-label={t('workspace.sectionUp', { name: s.title })}
                    onClick={() => moveSection(si, -1)}
                  >
                    ↑
                  </button>
                  <button
                    className="button secondary small"
                    disabled={locked || si === c.sections!.length - 1}
                    aria-label={t('workspace.sectionDown', { name: s.title })}
                    onClick={() => moveSection(si, 1)}
                  >
                    ↓
                  </button>
                  <button
                    className="text-button danger"
                    disabled={locked || s.lessons.some((l) => publishedLessonIds.has(l.id))}
                    onClick={() => {
                      if (window.confirm(t('workspace.removeSectionConfirm')))
                        change((n) => {
                          n.document.course.sections!.splice(si, 1);
                        });
                    }}
                  >
                    {t('workspace.removeSection')}
                  </button>
                </div>
                {s.lessons.map((l, li) => (
                  <div className="lesson-row" key={l.id}>
                    <button className="text-button" onClick={() => setSelected(l.id)}>
                      {l.title} · {lessonTypes[l.type]}
                    </button>
                    <button
                      className="icon-button"
                      disabled={locked || li === 0}
                      aria-label={t('workspace.lessonUp', { name: l.title })}
                      onClick={() => moveLesson(s.id, li, -1)}
                    >
                      ↑
                    </button>
                    <button
                      className="icon-button"
                      disabled={locked || li === s.lessons.length - 1}
                      aria-label={t('workspace.lessonDown', { name: l.title })}
                      onClick={() => moveLesson(s.id, li, 1)}
                    >
                      ↓
                    </button>
                    <button
                      className="button secondary small"
                      disabled={locked}
                      aria-label={`${l.title} dersini kopyala`}
                      onClick={() =>
                        change((next) => {
                          duplicateLesson(next, l.id);
                        })
                      }
                    >
                      {t('workspace.duplicateLesson')}
                    </button>
                  </div>
                ))}
                {!locked && (
                  <button
                    className="button secondary small"
                    onClick={() => {
                      const id = crypto.randomUUID();
                      change((n) => {
                        n.document.course.sections![si].lessons.push({
                          id,
                          title: t('workspace.newLessonTitle'),
                          type: 'ARTICLE',
                          orderIndex: s.lessons.length,
                          previewAllowed: false,
                          content: '',
                        });
                      });
                      setSelected(id);
                    }}
                  >
                    {t('workspace.addLesson')}
                  </button>
                )}
              </article>
            ))}
            {!locked && (
              <div className="form-actions">
                <button
                  className="button secondary"
                  onClick={() =>
                    change((n) => {
                      n.document.course.sections ||= [];
                      n.document.course.sections.push({
                        id: crypto.randomUUID(),
                        title: t('workspace.newSection'),
                        orderIndex: n.document.course.sections.length,
                        lessons: [],
                      });
                    })
                  }
                >
                  {t('workspace.addSection')}
                </button>
                <Link className="button secondary" to={`/media?course=${courseId}`}>
                  {t('workspace.bulkVideo')}
                </Link>
              </div>
            )}
          </section>
        </>
      )}
      {!review && (
        <>
          <div className="feature-tabs">
            {[
              ['students', t('workspace.toolStudents')],
              ['deadlines', t('deadline.managerTitle')],
              ['reports', t('workspace.toolReports')],
              ['announcements', t('learning.tabAnnouncements')],
              ['questions', t('learning.tabQuestions')],
              ['versions', t('workspace.toolVersions')],
              ['team', t('workspace.toolTeam')],
            ]
              .filter(([key]) => canManage || ['team', 'versions', 'deadlines'].includes(key))
              .filter(
                ([key]) =>
                  key !== 'deadlines' ||
                  session?.user.role !== 'ADMIN' ||
                  session.user.id === c.instructorId,
              )
              .map(([key, label]) => (
                <button
                  className="button secondary"
                  key={key}
                  onClick={() => setTool(tool === key ? undefined : key)}
                >
                  {label}
                </button>
              ))}
          </div>
          {tool === 'students' && <CourseStudents courseId={courseId} />}{' '}
          {tool === 'deadlines' && <DeadlinesAndExtensions courseId={courseId} />}
          {tool === 'reports' && <CourseAnalytics courseId={courseId} course={c} />}{' '}
          {tool === 'announcements' && <Announcements courseId={courseId} instructor />}
          {tool === 'questions' && (
            <CourseDiscussion courseId={courseId} instructorId={c.instructorId} />
          )}{' '}
          {tool === 'versions' && <VersionHistory courseId={courseId} />}
          {tool === 'team' && <CourseTeam courseId={courseId} />}
        </>
      )}
      {lesson && (
        <Modal title={lesson.title} onClose={() => setSelected(undefined)}>
          <fieldset disabled={locked || uploading} className="workspace-fields">
            <Field label={t('workspace.lessonTitle')}>
              <input
                value={lesson.title}
                maxLength={200}
                onChange={(e) =>
                  editLesson((l) => {
                    l.title = e.target.value;
                  })
                }
              />
            </Field>
            <Field label={t('workspace.lessonType')}>
              <select
                disabled={publishedLessonIds.has(lesson.id)}
                value={lesson.type}
                onChange={(e) =>
                  editLesson((l) => {
                    l.type = e.target.value as Lesson['type'];
                  })
                }
              >
                {Object.entries(lessonTypes).map(([v, label]) => (
                  <option key={v} value={v}>
                    {label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t('workspace.section')}>
              <select
                value={c.sections?.find((s) => s.lessons.some((l) => l.id === lesson.id))?.id}
                onChange={(e) =>
                  change((n) => {
                    const sections = n.document.course.sections!;
                    const source = sections.find((s) => s.lessons.some((l) => l.id === lesson.id))!;
                    source.lessons = source.lessons.filter((l) => l.id !== lesson.id);
                    sections.find((s) => s.id === e.target.value)!.lessons.push(lesson);
                  })
                }
              >
                {c.sections?.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title}
                  </option>
                ))}
              </select>
            </Field>
            <label className="checkbox-field">
              <input
                type="checkbox"
                checked={lesson.previewAllowed}
                onChange={(e) =>
                  editLesson((l) => {
                    l.previewAllowed = e.target.checked;
                  })
                }
              />{' '}
              {t('workspace.previewable')}
            </label>
            <Field
              label={
                lesson.type === 'ASSIGNMENT'
                  ? t('workspace.assignmentBrief')
                  : t('workspace.lessonText')
              }
            >
              <RichTextEditor
                rows={7}
                value={lesson.content || ''}
                onChange={(value) =>
                  editLesson((l) => {
                    l.content = value;
                  })
                }
              />
            </Field>
            {lesson.type === 'VIDEO' && (
              <>
                <Field label={t('workspace.lessonVideo')}>
                  <select
                    value={lesson.videoUrl || ''}
                    onChange={(e) =>
                      editLesson((l) => {
                        l.videoUrl = e.target.value;
                      })
                    }
                  >
                    <option value="">{t('workspace.chooseVideo')}</option>
                    {lesson.videoUrl &&
                      !media.data?.content.some((m) => m.streamUrl === lesson.videoUrl) && (
                        <option value={lesson.videoUrl}>{t('workspace.currentVideo')}</option>
                      )}
                    {media.data?.content
                      .filter(
                        (m) =>
                          m.type === 'VIDEO' &&
                          m.status === 'READY' &&
                          (!m.courseId || m.courseId === courseId),
                      )
                      .map((m) => (
                        <option key={m.id} value={m.streamUrl}>
                          {m.originalFileName}
                        </option>
                      ))}
                  </select>
                </Field>
                <p className="muted">{t('workspace.videosWhenReady')}</p>
              </>
            )}
            {lesson.type === 'QUIZ' && (
              <>
                <h3>{t('workspace.quizBank')}</h3>
                <div className="form-grid">
                  <Field label={t('workspace.passingScore')}>
                    <input
                      type="number"
                      min="1"
                      max="100"
                      value={w.document.quizzes[lesson.id]?.passingScore ?? 70}
                      onChange={(e) =>
                        setQuiz((q) => {
                          q.passingScore = Number(e.target.value);
                        })
                      }
                    />
                  </Field>
                  {[
                    ['maxAttempts', t('workspace.maxAttempts')],
                    ['timeLimitSeconds', t('workspace.timeLimit')],
                    ['questionCount', t('workspace.questionCount')],
                  ].map(([key, label]) => (
                    <Field key={key} label={label}>
                      <input
                        type="number"
                        min="1"
                        value={w.document.quizzes[lesson.id]?.[key as 'maxAttempts'] ?? ''}
                        onChange={(e) =>
                          setQuiz((q) => {
                            q[key as 'maxAttempts'] = e.target.value
                              ? Number(e.target.value)
                              : undefined;
                          })
                        }
                      />
                    </Field>
                  ))}
                </div>
                <label>
                  <input
                    type="checkbox"
                    checked={w.document.quizzes[lesson.id]?.randomize ?? false}
                    onChange={(e) =>
                      setQuiz((q) => {
                        q.randomize = e.target.checked;
                      })
                    }
                  />{' '}
                  {t('workspace.randomize')}
                </label>
                {w.document.quizzes[lesson.id]?.questions.map((q, qi) => (
                  <article className="panel" key={q.id}>
                    <Field label={`Soru ${qi + 1}`}>
                      <textarea
                        value={q.prompt}
                        onChange={(e) =>
                          setQuiz((quiz) => {
                            quiz.questions[qi].prompt = e.target.value;
                          })
                        }
                      />
                    </Field>
                    {q.options.map((o, oi) => (
                      <Field key={oi} label={t('workspace.optionN', { n: oi + 1 })}>
                        <input
                          value={o}
                          onChange={(e) =>
                            setQuiz((quiz) => {
                              quiz.questions[qi].options[oi] = e.target.value;
                            })
                          }
                        />
                      </Field>
                    ))}
                    <Field label={t('workspace.correctOption')}>
                      <select
                        value={q.correctOption ?? 0}
                        onChange={(e) =>
                          setQuiz((quiz) => {
                            quiz.questions[qi].correctOption = Number(e.target.value);
                          })
                        }
                      >
                        {q.options.map((_, i) => (
                          <option value={i} key={i}>
                            {i + 1}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label={t('workspace.explanation')}>
                      <textarea
                        value={q.explanation || ''}
                        onChange={(e) =>
                          setQuiz((quiz) => {
                            quiz.questions[qi].explanation = e.target.value;
                          })
                        }
                      />
                    </Field>
                    <div className="form-actions">
                      <button
                        className="button secondary small"
                        disabled={q.options.length >= 8}
                        onClick={() =>
                          setQuiz((quiz) => {
                            quiz.questions[qi].options.push('');
                          })
                        }
                      >
                        {t('workspace.addOption')}
                      </button>
                      <button
                        className="text-button danger"
                        onClick={() =>
                          setQuiz((quiz) => {
                            quiz.questions.splice(qi, 1);
                          })
                        }
                      >
                        {t('workspace.removeQuestion')}
                      </button>
                    </div>
                  </article>
                ))}
                <button
                  className="button secondary"
                  onClick={() =>
                    setQuiz((q) => {
                      q.questions.push(blankQuestion());
                    })
                  }
                >
                  {t('workspace.addQuestion')}
                </button>
              </>
            )}
            <h3>{t('workspace.resources')}</h3>
            {(w.document.materials[lesson.id] || []).map((m, i) => (
              <div className="panel" key={i}>
                <Field label={t('workspace.resourceName')}>
                  <input
                    value={m.title}
                    onChange={(e) =>
                      change((n) => {
                        n.document.materials[lesson.id][i].title = e.target.value;
                      })
                    }
                  />
                </Field>
                <Field label={t('workspace.address')}>
                  <input
                    value={m.url}
                    onChange={(e) =>
                      change((n) => {
                        n.document.materials[lesson.id][i].url = e.target.value;
                      })
                    }
                  />
                </Field>
                <Field label={t('workspace.resourceType')}>
                  <select
                    value={m.type}
                    onChange={(e) =>
                      change((n) => {
                        n.document.materials[lesson.id][i].type = e.target
                          .value as Material['type'];
                      })
                    }
                  >
                    <option value="RESOURCE">{t('workspace.typeResource')}</option>
                    <option value="SUBTITLE">{t('workspace.typeSubtitle')}</option>
                  </select>
                </Field>
                {m.type === 'SUBTITLE' && (
                  <Field label={t('workspace.languageCode')}>
                    <input
                      value={m.language || ''}
                      onChange={(e) =>
                        change((n) => {
                          n.document.materials[lesson.id][i].language = e.target.value;
                        })
                      }
                    />
                  </Field>
                )}
                <button
                  className="text-button danger"
                  onClick={() =>
                    change((n) => {
                      n.document.materials[lesson.id].splice(i, 1);
                    })
                  }
                >
                  {t('workspace.removeResource')}
                </button>
              </div>
            ))}
            <div className="form-actions">
              <button
                className="button secondary"
                onClick={() =>
                  change((n) => {
                    n.document.materials[lesson.id] ||= [];
                    n.document.materials[lesson.id].push({
                      title: t('workspace.newResourceTitle'),
                      url: '',
                      type: 'RESOURCE',
                    });
                  })
                }
              >
                {t('workspace.addLink')}
              </button>
              <label className="button secondary">
                {t('workspace.uploadFile')}
                <input
                  className="sr-only"
                  type="file"
                  accept=".pdf,.txt,.vtt"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f)
                      void uploadMaterial(
                        f,
                        f.name.toLowerCase().endsWith('.vtt') ? 'SUBTITLE' : 'RESOURCE',
                      );
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
            <button
              className="text-button danger"
              disabled={publishedLessonIds.has(lesson.id)}
              onClick={() => {
                if (window.confirm(t('workspace.removeLessonConfirm'))) {
                  change((n) => {
                    for (const s of n.document.course.sections!)
                      s.lessons = s.lessons.filter((l) => l.id !== lesson.id);
                    delete n.document.quizzes[lesson.id];
                    delete n.document.materials[lesson.id];
                  });
                  setSelected(undefined);
                }
              }}
            >
              {t('workspace.removeLesson')}
            </button>
          </fieldset>
          {!!uploadError && <ErrorBox error={uploadError} />}{' '}
          {uploading && <p role="status">{t('workspace.uploading')}</p>}
          {!review && canManage && lesson.type === 'ASSIGNMENT' && (
            <AssignmentGrading courseId={courseId} lessonId={lesson.id} />
          )}
          <p className="muted">{t('workspace.lessonSaveHint')}</p>
          <button className="button primary" onClick={() => setSelected(undefined)}>
            {t('workspace.finishEditing')}
          </button>
        </Modal>
      )}
    </>
  );
}
function VersionHistory({ courseId }: { courseId: string }) {
  const q = useQuery({
    queryKey: ['versions', courseId],
    queryFn: ({ signal }) =>
      api<{ version_number: number; published_at: string }[]>(`/courses/${courseId}/versions`, {
        signal,
      }),
  });
  return (
    <section className="panel">
      <h2>{t('workspace.toolVersions')}</h2>
      {q.error ? (
        <ErrorBox error={q.error} />
      ) : q.isPending ? (
        <Loading />
      ) : (
        <ul>
          {q.data?.map((v) => (
            <li key={v.version_number}>
              {t('workspace.version', { n: v.version_number })} · {dateTime(v.published_at)}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
