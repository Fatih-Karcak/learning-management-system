import { useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import { t } from './i18n';

// Markdown stays compatible with saved courses; raw HTML is never executed in the preview.
export default function RichTextEditor({
  value,
  defaultValue = '',
  onChange,
  id,
  name,
  disabled,
  required,
  rows = 7,
  maxLength = 100000,
  'aria-describedby': describedBy,
}: {
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  id?: string;
  name?: string;
  disabled?: boolean;
  required?: boolean;
  rows?: number;
  maxLength?: number;
  'aria-describedby'?: string;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const [local, setLocal] = useState(defaultValue);
  const [preview, setPreview] = useState(false);
  const [error, setError] = useState('');
  const content = value ?? local;
  function update(next: string) {
    setLocal(next);
    onChange?.(next);
  }
  function format(before: string, after = '', placeholder = 'metin', lines = false) {
    const input = ref.current;
    if (!input || input.disabled || input.matches(':disabled')) return;
    let start = input.selectionStart,
      end = input.selectionEnd;
    if (lines) {
      start = content.lastIndexOf('\n', start - 1) + 1;
      const nextBreak = content.indexOf('\n', end);
      end = nextBreak < 0 ? content.length : nextBreak;
    }
    const selected = content.slice(start, end) || placeholder;
    const inserted = lines
      ? selected
          .split('\n')
          .map((line, index) => `${before === '1. ' ? `${index + 1}. ` : before}${line}`)
          .join('\n')
      : before + selected + after;
    const next = content.slice(0, start) + inserted + content.slice(end);
    if (next.length > maxLength) {
      setError(t('editor.tooLong'));
      return;
    }
    update(next);
    setError('');
    requestAnimationFrame(() => {
      input.focus();
      input.setSelectionRange(start, start + inserted.length);
    });
  }
  // [label, before, after, line-based]
  const tools: [string, string, string, boolean][] = [
    [t('editor.bold'), '**', '**', false],
    [t('editor.italic'), '*', '*', false],
    [t('editor.heading'), '## ', '', true],
    [t('editor.bullets'), '- ', '', true],
    [t('editor.numbered'), '1. ', '', true],
    [t('editor.quote'), '> ', '', true],
    [t('editor.code'), '\n```\n', '\n```\n', false],
  ];
  return (
    <div className="rich-editor">
      <div role="toolbar" aria-label={t('editor.toolbar')} className="form-actions rich-toolbar">
        {tools.map(([label, before, after, lines]) => (
          <button
            key={label}
            type="button"
            className="button secondary small"
            disabled={disabled}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => format(before, after, t('editor.placeholderText'), lines)}
          >
            {label}
          </button>
        ))}
        <button
          type="button"
          className="button secondary small"
          disabled={disabled}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            const url = window.prompt(t('editor.linkPrompt'), 'https://');
            if (!url) return;
            try {
              const parsed = new URL(url);
              if (
                parsed.protocol !== 'https:' ||
                parsed.username ||
                parsed.password ||
                /[\s<>]/.test(url)
              )
                throw new Error();
              format(
                '[',
                `](${url.replaceAll('(', '%28').replaceAll(')', '%29')})`,
                t('editor.linkText'),
              );
            } catch {
              setError(t('editor.invalidLink'));
            }
          }}
        >
          {t('editor.link')}
        </button>
        <button
          type="button"
          className="button secondary small"
          aria-pressed={preview}
          onClick={() => setPreview(!preview)}
        >
          {t('editor.preview')}
        </button>
      </div>
      <textarea
        ref={ref}
        id={id}
        name={name}
        value={content}
        required={required}
        rows={rows}
        disabled={disabled}
        maxLength={maxLength}
        aria-describedby={describedBy}
        onChange={(e) => update(e.target.value)}
      />
      {error && (
        <p role="alert" className="notice error">
          {error}
        </p>
      )}
      {preview && (
        <div className="rich-preview markdown" role="region" aria-label={t('editor.previewRegion')}>
          <ReactMarkdown skipHtml>{content || t('editor.previewEmpty')}</ReactMarkdown>
        </div>
      )}
    </div>
  );
}
