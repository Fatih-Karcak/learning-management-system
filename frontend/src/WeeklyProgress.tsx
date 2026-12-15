import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Flame, Pencil } from 'lucide-react';
import { api, body } from './api';
import { intlLocale, t } from './i18n';
import { weekdayIndex, weeklyPace } from './progressMath';
import type { AccountPreferences, AchievementSummary, StudyDay } from './types';
import { ErrorBox, Loading, Success } from './ui';

export const DEFAULT_WEEKLY_GOAL = 60;

export function useAchievementSummary(enabled = true) {
  return useQuery({
    queryKey: ['achievements'],
    queryFn: ({ signal }) =>
      api<AchievementSummary>('/enrollments/learning/achievements', { signal }),
    enabled,
  });
}
export function usePreferences(enabled = true) {
  return useQuery({
    queryKey: ['preferences'],
    queryFn: ({ signal }) => api<AccountPreferences>('/users/me/preferences', { signal }),
    enabled,
  });
}

function weekdayName(isoDate: string, style: 'short' | 'long') {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Intl.DateTimeFormat(intlLocale(), { weekday: style, timeZone: 'UTC' }).format(
    new Date(Date.UTC(y, m - 1, d)),
  );
}

/** Seven bars, Monday to Sunday, with the average daily share of the goal as a dashed line. */
function WeekChart({ week, today, goal }: { week: StudyDay[]; today: string; goal: number }) {
  const dailyGoal = Math.ceil(goal / 7);
  const scale = Math.max(1, dailyGoal * 1.25, ...week.map((d) => d.minutes));
  return (
    <figure className="week-chart">
      <div className="week-chart-plot" role="group" aria-label={t('progress.chartLabel')}>
        <span
          className="week-chart-goal"
          style={{ bottom: `${(dailyGoal / scale) * 100}%` }}
          aria-hidden="true"
        >
          <span>{t('progress.dailyGoal', { n: dailyGoal })}</span>
        </span>
        {week.map((d) => {
          const label = t('progress.dayTooltip', {
            day: weekdayName(d.day, 'long'),
            minutes: d.minutes,
            lessons: d.lessons,
          });
          return (
            <div
              className={`week-chart-col${d.day === today ? ' today' : ''}`}
              key={d.day}
              tabIndex={0}
              aria-label={label}
            >
              {d.minutes > 0 && (
                <span
                  className="week-chart-bar"
                  style={{ height: `${(d.minutes / scale) * 100}%` }}
                />
              )}
              <span className="week-chart-tip" role="tooltip">
                {label}
              </span>
            </div>
          );
        })}
      </div>
      <div className="week-chart-days" aria-hidden="true">
        {week.map((d) => (
          <span key={d.day} className={d.day === today ? 'today' : undefined}>
            {weekdayName(d.day, 'short')}
          </span>
        ))}
      </div>
      <table className="sr-only">
        <caption>{t('progress.chartLabel')}</caption>
        <thead>
          <tr>
            <th scope="col">{t('progress.tableDay')}</th>
            <th scope="col">{t('progress.tableMinutes')}</th>
            <th scope="col">{t('progress.tableLessons')}</th>
          </tr>
        </thead>
        <tbody>
          {week.map((d) => (
            <tr key={d.day}>
              <th scope="row">{weekdayName(d.day, 'long')}</th>
              <td>{d.minutes}</td>
              <td>{d.lessons}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

function GoalEditor({
  preferences,
  onDone,
}: {
  preferences: AccountPreferences;
  onDone: (saved: boolean) => void;
}) {
  const client = useQueryClient();
  const save = useMutation({
    mutationFn: (weeklyTargetMinutes: number) =>
      api('/users/me/preferences', {
        method: 'PUT',
        body: body({ ...preferences, weeklyTargetMinutes }),
      }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['preferences'] });
      onDone(true);
    },
  });
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    save.mutate(Number(new FormData(e.currentTarget).get('goal')));
  }
  return (
    <form className="goal-editor" onSubmit={submit}>
      <label>
        {t('progress.goalLabel')}
        <input
          name="goal"
          type="number"
          min={10}
          max={3000}
          step={5}
          required
          autoFocus
          defaultValue={preferences.weeklyTargetMinutes}
        />
      </label>
      <button className="button primary small" disabled={save.isPending}>
        {t('common.save')}
      </button>
      <button type="button" className="text-button" onClick={() => onDone(false)}>
        {t('common.cancel')}
      </button>
      {save.error && <ErrorBox error={save.error} />}
    </form>
  );
}

/** "This week you studied 45 min, 75% of your goal" card with streak and a daily chart. */
export function WeeklyProgress({ showLink = true }: { showLink?: boolean }) {
  const summary = useAchievementSummary();
  const preferences = usePreferences();
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState(false);
  if (summary.isPending) return <Loading />;
  if (summary.error) return <ErrorBox error={summary.error} retry={() => void summary.refetch()} />;
  const s = summary.data;
  // An older or unexpected server response is treated as "nothing to show" instead of crashing the page.
  if (!s || !Array.isArray(s.week) || !s.today) return null;
  const goal = preferences.data?.weeklyTargetMinutes ?? DEFAULT_WEEKLY_GOAL;
  const pace = weeklyPace(s.weekMinutes, goal, weekdayIndex(s.today));
  const message =
    pace.state === 'reached'
      ? t('progress.goalReached')
      : pace.state === 'ahead'
        ? t('progress.onTrack', { remaining: pace.remaining })
        : pace.state === 'lastDay'
          ? t('progress.lastDay', { remaining: pace.remaining })
          : t('progress.behind', {
              remaining: pace.remaining,
              perDay: pace.perDay,
              days: pace.daysLeft,
            });
  return (
    <section className="panel weekly-progress" aria-labelledby="weekly-progress-title">
      <div className="weekly-progress-head">
        <div>
          <h2 id="weekly-progress-title">{t('progress.title')}</h2>
          <p className="weekly-hero">
            <strong>{s.weekMinutes}</strong>
            <span>{t('progress.ofGoal', { goal })}</span>
          </p>
        </div>
        <div
          className={`streak-chip${s.currentStreak > 0 ? ' active' : ''}`}
          title={
            s.currentStreak === 0
              ? t('progress.noStreak')
              : s.activeToday
                ? t('progress.streakToday')
                : t('progress.keepStreak')
          }
        >
          <Flame size={18} aria-hidden="true" />
          <span>
            {s.currentStreak > 0
              ? t('progress.streak', { n: s.currentStreak })
              : t('progress.noStreak')}
          </span>
        </div>
      </div>
      <div className="goal-meter">
        <progress max={100} value={Math.min(100, pace.percent)} aria-labelledby="goal-percent" />
        <span id="goal-percent">{t('progress.goalPercent', { percent: pace.percent })}</span>
      </div>
      <p className={`pace-message ${pace.state}`}>{message}</p>
      {s.currentStreak > 0 && !s.activeToday && (
        <p className="muted streak-hint">{t('progress.keepStreak')}</p>
      )}
      <WeekChart week={s.week} today={s.today} goal={goal} />
      <div className="weekly-progress-foot">
        <span className="muted">
          {s.weekLessons > 0 ? t('progress.lessonsThisWeek', { n: s.weekLessons }) : null}
        </span>
        <div className="weekly-progress-actions">
          {preferences.data && !editing && (
            <button
              type="button"
              className="text-button"
              onClick={() => {
                setSaved(false);
                setEditing(true);
              }}
            >
              <Pencil size={15} aria-hidden="true" /> {t('progress.editGoal')}
            </button>
          )}
          {showLink && (
            <Link className="inline-link" to="/achievements">
              {t('progress.seeAchievements')} <ArrowRight size={16} />
            </Link>
          )}
        </div>
      </div>
      {editing && preferences.data && (
        <GoalEditor
          preferences={preferences.data}
          onDone={(ok) => {
            setEditing(false);
            setSaved(ok);
          }}
        />
      )}
      {saved && <Success>{t('progress.goalSaved')}</Success>}
      <p className="muted small-note">{t('progress.minutesNote')}</p>
    </section>
  );
}
