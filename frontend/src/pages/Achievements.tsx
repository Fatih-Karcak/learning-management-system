import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Award,
  BookCheck,
  Clock,
  Flame,
  Footprints,
  GraduationCap,
  Library,
  Lock,
  Medal,
  Mountain,
  Sparkles,
  Target,
  Trophy,
  type LucideIcon,
} from 'lucide-react';
import { api, body } from '../api';
import { t } from '../i18n';
import { useAuth } from '../auth';
import type { AchievementBadge, BadgeCode, Leaderboard } from '../types';
import { ErrorBox, Field, Loading, PageTitle, Submit, Success } from '../ui';
import { WeeklyProgress, useAchievementSummary } from '../WeeklyProgress';

const badgeIcons: Record<BadgeCode, LucideIcon> = {
  FIRST_LESSON: Footprints,
  STREAK_3: Flame,
  HOURS_1: Clock,
  LESSONS_10: BookCheck,
  FIRST_COURSE: GraduationCap,
  STREAK_7: Sparkles,
  HOURS_10: Target,
  LESSONS_50: Library,
  COURSES_5: Award,
  STREAK_30: Mountain,
};

function duration(minutes: number) {
  return t('achievements.hours', { h: Math.floor(minutes / 60), m: minutes % 60 });
}

function BadgeCard({ badge }: { badge: AchievementBadge }) {
  const Icon = badge.earned ? badgeIcons[badge.code] : Lock;
  const title = t(`badge.${badge.code}.title`);
  return (
    <li className={`badge-card${badge.earned ? ' earned' : ''}`}>
      <span className="badge-icon" aria-hidden="true">
        <Icon size={24} />
      </span>
      <div>
        <h3>{title}</h3>
        <p>{t(`badge.${badge.code}.text`)}</p>
        {badge.earned ? (
          <span className="badge-state">{t('achievements.earned')}</span>
        ) : (
          <div className="badge-progress">
            <progress
              max={badge.target}
              value={badge.progress}
              aria-label={`${title}: ${t('achievements.progress', { progress: badge.progress, target: badge.target })}`}
            />
            <span>
              {t('achievements.progress', { progress: badge.progress, target: badge.target })}
            </span>
          </div>
        )}
      </div>
    </li>
  );
}

function LeaderboardSection() {
  const { session } = useAuth();
  const client = useQueryClient();
  const board = useQuery({
    queryKey: ['leaderboard'],
    queryFn: ({ signal }) => api<Leaderboard>('/enrollments/learning/leaderboard', { signal }),
    // Tolerate a partial response (e.g. an older server) rather than crashing the page.
    select: (data): Leaderboard => ({
      ...data,
      entries: Array.isArray(data?.entries) ? data.entries : [],
      visible: Boolean(data?.visible),
      myMinutes: data?.myMinutes ?? 0,
    }),
  });
  const [saved, setSaved] = useState(false);
  const save = useMutation({
    mutationFn: (data: { visible: boolean; displayName: string }) =>
      api<Leaderboard>('/enrollments/learning/leaderboard', { method: 'PUT', body: body(data) }),
    onSuccess: (data) => {
      client.setQueryData(['leaderboard'], data);
      setSaved(true);
    },
  });
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaved(false);
    const f = new FormData(e.currentTarget);
    save.mutate({ visible: f.has('visible'), displayName: String(f.get('displayName') || '') });
  }
  const user = session?.user;
  // A first-name-and-initial suggestion; the learner can change it before joining.
  const suggestion = user ? `${user.firstName} ${user.lastName.charAt(0)}.`.slice(0, 40) : '';
  return (
    <section className="panel leaderboard" aria-labelledby="leaderboard-title">
      <h2 id="leaderboard-title">
        <Trophy size={20} aria-hidden="true" /> {t('leaderboard.title')}
      </h2>
      <p className="muted">{t('leaderboard.text')}</p>
      {board.isPending ? (
        <Loading />
      ) : board.error ? (
        <ErrorBox error={board.error} retry={() => void board.refetch()} />
      ) : (
        <>
          {board.data.entries.length === 0 ? (
            <p className="empty-inline">{t('leaderboard.empty')}</p>
          ) : (
            <table className="leaderboard-table">
              <thead>
                <tr>
                  <th scope="col">{t('leaderboard.rank')}</th>
                  <th scope="col">{t('leaderboard.name')}</th>
                  <th scope="col" className="numeric">
                    {t('leaderboard.minutes')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {board.data.entries.map((entry) => (
                  <tr key={entry.rank} className={entry.me ? 'me' : undefined}>
                    <td>
                      {entry.rank <= 3 ? (
                        <span className={`medal medal-${entry.rank}`}>
                          <Medal size={16} aria-hidden="true" /> {entry.rank}
                        </span>
                      ) : (
                        entry.rank
                      )}
                    </td>
                    <td>
                      {entry.displayName}
                      {entry.me && <span className="you-tag">{t('leaderboard.you')}</span>}
                    </td>
                    <td className="numeric">{entry.minutes}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="leaderboard-me">
            {!board.data.visible
              ? t('leaderboard.hidden', { minutes: board.data.myMinutes })
              : board.data.myRank
                ? t('leaderboard.myRank', {
                    rank: board.data.myRank,
                    minutes: board.data.myMinutes,
                  })
                : t('leaderboard.notRanked')}
          </p>
          <form className="leaderboard-form" onSubmit={submit} key={String(board.dataUpdatedAt)}>
            <label className="checkbox-field">
              <input type="checkbox" name="visible" defaultChecked={board.data.visible} />
              {t('leaderboard.join')}
            </label>
            <Field label={t('leaderboard.nickname')} hint={t('leaderboard.nicknameHint')}>
              <input
                name="displayName"
                required
                minLength={2}
                maxLength={40}
                pattern="[\p{L}\p{N} ._\-]{2,40}"
                defaultValue={board.data.displayName ?? suggestion}
                autoComplete="nickname"
              />
            </Field>
            <p className="muted small-note">{t('leaderboard.privacy')}</p>
            <Submit busy={save.isPending}>{t('leaderboard.save')}</Submit>
            {save.error && <ErrorBox error={save.error} />}
            {saved && <Success>{t('leaderboard.saved')}</Success>}
          </form>
        </>
      )}
    </section>
  );
}

export default function Achievements() {
  const summary = useAchievementSummary();
  const s = summary.data;
  const badges = Array.isArray(s?.badges) ? s.badges : [];
  const earned = badges.filter((b) => b.earned).length;
  return (
    <>
      <PageTitle
        eyebrow={t('achievements.eyebrow')}
        title={t('route.achievements')}
        description={t('achievements.description')}
      />
      <WeeklyProgress showLink={false} />
      {summary.error ? null : !s ? (
        <Loading />
      ) : (
        <>
          <div className="stats-grid achievement-stats">
            {[
              {
                label: t('achievements.currentStreak'),
                value: t('achievements.days', { n: s.currentStreak }),
                icon: Flame,
              },
              {
                label: t('achievements.longestStreak'),
                value: t('achievements.days', { n: s.longestStreak }),
                icon: Mountain,
              },
              {
                label: t('achievements.totalTime'),
                value: duration(s.totals.totalMinutes),
                icon: Clock,
              },
              {
                label: t('achievements.lessons'),
                value: s.totals.lessonsCompleted,
                icon: BookCheck,
              },
            ].map(({ label, value, icon: Icon }) => (
              <div className="stat-card" key={label}>
                <span className="stat-icon">
                  <Icon size={21} />
                </span>
                <div>
                  <strong>{value}</strong>
                  <p>{label}</p>
                </div>
              </div>
            ))}
          </div>
          <section className="panel" aria-labelledby="badges-title">
            <div className="section-heading compact">
              <h2 id="badges-title">{t('achievements.badgesTitle')}</h2>
              <span className="muted">
                {t('achievements.badgesEarned', { earned, total: badges.length })}
              </span>
            </div>
            <ul className="badge-grid">
              {badges.map((badge) => (
                <BadgeCard key={badge.code} badge={badge} />
              ))}
            </ul>
          </section>
        </>
      )}
      <LeaderboardSection />
    </>
  );
}
