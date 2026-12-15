import { useId, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api } from './api';
import { t } from './i18n';
import type { Course, Page } from './types';
import { useDebounced } from './ui';

/** The two list endpoints name their search parameter differently. */
const searchParam = { '/courses/mine': 'q', '/courses/admin': 'query' } as const;

/**
 * A course selector that searches on the server instead of loading every course into a list.
 * Shows the 20 best matches for the typed text (debounced); the selected course stays selectable
 * even when it is not among the current matches. `source` is the list endpoint the caller may
 * use: the instructor's own courses or, for admins, all courses.
 */
export function CoursePicker({
  source,
  value,
  onChange,
  label,
  emptyLabel,
  name,
  required,
}: {
  source: '/courses/mine' | '/courses/admin';
  value: string;
  onChange: (id: string, course?: Pick<Course, 'id' | 'title'>) => void;
  label: string;
  emptyLabel: string;
  name?: string;
  required?: boolean;
}) {
  const id = useId();
  const [query, setQuery] = useState('');
  const [chosen, setChosen] = useState<Pick<Course, 'id' | 'title'>>();
  const term = useDebounced(query.trim(), 300);
  const results = useQuery({
    queryKey: ['course-picker', source, term],
    queryFn: ({ signal }) =>
      api<Page<Course>>(
        `${source}?size=20&sort=title,asc${term ? `&${searchParam[source]}=${encodeURIComponent(term)}` : ''}`,
        { signal },
      ),
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });
  // The selected course may come from the URL; look its title up once if it is not listed.
  const listed = results.data?.content ?? [];
  const known = chosen?.id === value ? chosen : listed.find((c) => c.id === value);
  const selected = useQuery({
    queryKey: ['course', value],
    queryFn: ({ signal }) => api<Course>(`/courses/${value}`, { signal }),
    enabled: !!value && !known && !results.isPending,
    staleTime: 60_000,
  });
  // A draft course may not be readable through the public course endpoint: keep it selectable.
  const current =
    known ??
    (value ? { id: value, title: selected.data?.title ?? t('picker.selected') } : undefined);
  const options =
    current && !listed.some((c) => c.id === current.id) ? [current, ...listed] : listed;
  const more = (results.data?.totalElements ?? 0) - listed.length;
  return (
    <div className="field course-picker">
      <label htmlFor={`${id}-search`}>{label}</label>
      <input
        id={`${id}-search`}
        type="search"
        value={query}
        placeholder={t('picker.search')}
        aria-controls={`${id}-select`}
        aria-describedby={`${id}-hint`}
        autoComplete="off"
        onChange={(e) => setQuery(e.target.value)}
      />
      <select
        id={`${id}-select`}
        name={name}
        required={required}
        aria-label={label}
        value={value}
        onChange={(e) => {
          const course = options.find((c) => c.id === e.target.value);
          setChosen(course);
          onChange(e.target.value, course);
        }}
      >
        <option value="">{emptyLabel}</option>
        {options.map((c) => (
          <option key={c.id} value={c.id}>
            {c.title}
          </option>
        ))}
      </select>
      <small id={`${id}-hint`} aria-live="polite">
        {results.isFetching
          ? t('picker.searching')
          : results.error
            ? t('picker.failed')
            : !listed.length && term
              ? t('picker.none')
              : more > 0
                ? t('picker.more', { n: more })
                : ''}
      </small>
    </div>
  );
}
