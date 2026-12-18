'use client';

import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Loader2, RotateCcw } from 'lucide-react';

import { type IndexedTaskItem, TaskList } from '@/components/TaskList';
import type { ApiErrorCode, MeetingSummary } from '@/lib/schemas';
import {
  formatResultAsMarkdown,
  formatTasksAsMarkdown,
  parseSummaryBlocks,
} from '@/lib/transcript-utils';

export type WorkspaceStatus = 'idle' | 'loading' | 'success' | 'error';

const FILTER_ALL = '__ALL__';
const FILTER_UNASSIGNED = '__UNASSIGNED__';

interface ResultPanelProps {
  status: WorkspaceStatus;
  result: MeetingSummary | null;
  errorMessage: string | null;
  errorCode: ApiErrorCode | null;
  processingMs: number | null;
  elapsedMs: number;
  isStale: boolean;
  checkedIndices: ReadonlySet<number>;
  onToggleTask: (index: number) => void;
  onRetry: () => void;
}

function formatSeconds(ms: number): string {
  return `${(ms / 1000).toFixed(1)} с`;
}

async function copyTextWithFallback(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to execCommand fallback
    }
  }

  if (typeof document === 'undefined') {
    return false;
  }

  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  let copied = false;
  try {
    copied = document.execCommand('copy');
  } catch {
    copied = false;
  } finally {
    document.body.removeChild(textarea);
  }
  return copied;
}

export function ResultPanel({
  status,
  result,
  errorMessage,
  errorCode,
  processingMs,
  elapsedMs,
  isStale,
  checkedIndices,
  onToggleTask,
  onRetry,
}: ResultPanelProps) {
  const [copiedTarget, setCopiedTarget] = useState<
    'summary' | 'tasks' | 'all' | null
  >(null);
  const [filterState, setFilterState] = useState<{
    forResult: MeetingSummary | null;
    value: string;
  }>({
    forResult: null,
    value: FILTER_ALL,
  });

  const assigneeFilter =
    filterState.forResult === result ? filterState.value : FILTER_ALL;

  useEffect(() => {
    if (!copiedTarget) {
      return;
    }
    const timer = setTimeout(() => {
      setCopiedTarget(null);
    }, 2000);
    return () => clearTimeout(timer);
  }, [copiedTarget]);

  async function handleCopy(text: string, target: 'summary' | 'tasks' | 'all') {
    const ok = await copyTextWithFallback(text);
    setCopiedTarget(ok ? target : null);
  }

  const summaryBlocks = useMemo(
    () => (result ? parseSummaryBlocks(result.summary) : []),
    [result]
  );

  const filterOptions = useMemo(() => {
    if (!result || result.tasks.length < 2) {
      return [];
    }

    const assignees: string[] = [];
    const seen = new Set<string>();
    let hasUnassigned = false;

    for (const task of result.tasks) {
      if (task.assignee) {
        if (!seen.has(task.assignee)) {
          seen.add(task.assignee);
          assignees.push(task.assignee);
        }
      } else {
        hasUnassigned = true;
      }
    }

    if (assignees.length === 0) {
      return [];
    }

    const options: Array<{ value: string; label: string }> = [
      { value: FILTER_ALL, label: 'Все' },
      ...assignees.map((name) => ({ value: name, label: name })),
    ];

    if (hasUnassigned) {
      options.push({ value: FILTER_UNASSIGNED, label: 'Без ответственного' });
    }

    return options;
  }, [result]);

  const filteredTasks = useMemo<IndexedTaskItem[]>(() => {
    if (!result) {
      return [];
    }

    return result.tasks
      .map((task, originalIndex) => ({ task, originalIndex }))
      .filter(({ task }) => {
        if (assigneeFilter === FILTER_ALL) {
          return true;
        }
        if (assigneeFilter === FILTER_UNASSIGNED) {
          return task.assignee === null;
        }
        return task.assignee === assigneeFilter;
      });
  }, [result, assigneeFilter]);

  const checkedCount = checkedIndices.size;
  const totalTasks = result?.tasks.length ?? 0;

  return (
    <section aria-live="polite" className="flex min-h-[400px] flex-col">
      <div className="flex min-h-[28px] flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="text-xs font-medium tracking-[0.04em] text-[var(--text-muted)] uppercase">
            Результат
          </span>
          {status === 'loading' ? (
            <span className="font-mono text-xs text-[var(--text-muted)] tabular-nums">
              {formatSeconds(elapsedMs)}
            </span>
          ) : null}
          {status === 'success' && processingMs !== null ? (
            <span className="font-mono text-xs text-[var(--text-muted)] tabular-nums">
              · {formatSeconds(processingMs)}
            </span>
          ) : null}
          {status === 'success' && isStale ? (
            <span className="rounded border border-[var(--warn-border)] bg-[var(--warn-bg)] px-2 py-0.5 font-mono text-[11px] text-[var(--warn-text)]">
              Текст изменён
            </span>
          ) : null}
        </div>

        {status === 'success' && result ? (
          <button
            type="button"
            onClick={() =>
              handleCopy(formatResultAsMarkdown(result, checkedIndices), 'all')
            }
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
          >
            {copiedTarget === 'all' ? (
              <>
                <Check
                  className="h-3.5 w-3.5 text-[var(--text-primary)]"
                  aria-hidden="true"
                />
                <span>Скопировано</span>
              </>
            ) : (
              <>
                <Copy
                  className="h-3.5 w-3.5 text-[var(--text-muted)]"
                  aria-hidden="true"
                />
                <span>Скопировать Markdown</span>
              </>
            )}
          </button>
        ) : null}
      </div>

      <div className="mt-4 flex flex-1 flex-col">
        {status === 'idle' ? (
          <div className="flex flex-1 flex-col pt-1">
            <h2 className="text-sm font-medium text-[var(--text-secondary)]">
              Здесь появится разбор встречи
            </h2>
            <p className="mt-1.5 max-w-[54ch] text-sm leading-[1.6] text-[var(--text-muted)]">
              Вставьте текст расшифровки в поле ввода, загрузите файл или
              выберите один из примеров — сервис выделит главные итоги и только
              явно поставленные задачи.
            </p>

            <div
              className="mt-8 space-y-6 opacity-65 select-none"
              aria-hidden="true"
            >
              <div className="space-y-2.5">
                <div className="h-2.5 w-24 rounded-full bg-[var(--border-subtle)]" />
                <div className="h-3 w-full max-w-[52ch] rounded-full bg-[var(--bg-skeleton)]" />
                <div className="h-3 w-11/12 max-w-[46ch] rounded-full bg-[var(--bg-skeleton)]" />
                <div className="h-3 w-3/4 max-w-[34ch] rounded-full bg-[var(--bg-skeleton)]" />
              </div>

              <div className="border-t border-[var(--border-subtle)]" />

              <div className="space-y-3.5">
                <div className="h-2.5 w-20 rounded-full bg-[var(--border-subtle)]" />
                <div className="flex items-center gap-3">
                  <div className="h-4 w-4 rounded border border-[var(--border-strong)]" />
                  <div className="h-3 w-2/3 max-w-[38ch] rounded-full bg-[var(--bg-skeleton)]" />
                </div>
                <div className="flex items-center gap-3">
                  <div className="h-4 w-4 rounded border border-[var(--border-strong)]" />
                  <div className="h-3 w-1/2 max-w-[28ch] rounded-full bg-[var(--bg-skeleton)]" />
                </div>
              </div>
            </div>
          </div>
        ) : null}

        {status === 'loading' ? (
          <div className="space-y-6 pt-1">
            <div className="flex items-center gap-2.5 text-sm text-[var(--text-secondary)]">
              <Loader2
                className="h-4 w-4 animate-spin text-[var(--text-muted)]"
                aria-hidden="true"
              />
              <span>Разбираем расшифровку…</span>
            </div>

            <div className="animate-pulse space-y-3" aria-hidden="true">
              <div className="h-3 w-28 rounded bg-[var(--bg-skeleton)]" />
              <div className="space-y-2.5">
                <div className="h-3.5 w-full rounded bg-[var(--bg-skeleton)]" />
                <div className="h-3.5 w-11/12 rounded bg-[var(--bg-skeleton)]" />
                <div className="h-3.5 w-3/4 rounded bg-[var(--bg-skeleton)]" />
              </div>
            </div>

            <div
              className="border-t border-[var(--border-subtle)]"
              aria-hidden="true"
            />

            <div className="animate-pulse space-y-3" aria-hidden="true">
              <div className="h-3 w-24 rounded bg-[var(--bg-skeleton)]" />
              <div className="divide-y divide-[var(--border-subtle)]">
                <div className="space-y-2 py-3.5 first:pt-1">
                  <div className="h-3.5 w-4/5 rounded bg-[var(--bg-skeleton)]" />
                  <div className="h-5 w-20 rounded bg-[var(--bg-tint)]" />
                </div>
                <div className="space-y-2 py-3.5">
                  <div className="h-3.5 w-2/3 rounded bg-[var(--bg-skeleton)]" />
                  <div className="h-5 w-24 rounded bg-[var(--bg-tint)]" />
                </div>
              </div>
            </div>
          </div>
        ) : null}

        {status === 'error' ? (
          <div className="pt-1">
            <div
              role="alert"
              className="rounded-lg border border-[var(--error-border)] bg-[var(--error-bg)] p-4 sm:p-5"
            >
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-medium text-[var(--error-text)]">
                  Не удалось обработать расшифровку
                </h2>
                {errorCode ? (
                  <span className="rounded border border-[var(--error-border)] bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--error-text)]">
                    {errorCode}
                  </span>
                ) : null}
              </div>
              <p className="mt-1.5 max-w-[64ch] text-sm leading-[1.6] text-[var(--error-text)]">
                {errorMessage ??
                  'Произошла ошибка при обращении к серверу. Попробуйте повторить попытку.'}
              </p>
              <p className="mt-2 text-xs text-[var(--text-muted)]">
                Введённый текст сохранён в поле ввода.
              </p>
              <button
                type="button"
                onClick={onRetry}
                className="mt-4 inline-flex cursor-pointer items-center gap-2 rounded-md border border-[var(--error-border)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
              >
                <RotateCcw
                  className="h-3.5 w-3.5 text-[var(--text-secondary)]"
                  aria-hidden="true"
                />
                <span>Повторить</span>
              </button>
            </div>
          </div>
        ) : null}

        {status === 'success' && result ? (
          <div className="pt-1">
            <div>
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xs font-medium tracking-[0.04em] text-[var(--text-muted)] uppercase">
                  Краткое резюме
                </h2>
                <button
                  type="button"
                  onClick={() => handleCopy(result.summary, 'summary')}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded px-1.5 py-0.5 text-xs font-medium text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                >
                  {copiedTarget === 'summary' ? (
                    <>
                      <Check
                        className="h-3 w-3 text-[var(--text-primary)]"
                        aria-hidden="true"
                      />
                      <span>Скопировано</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" aria-hidden="true" />
                      <span>Скопировать</span>
                    </>
                  )}
                </button>
              </div>

              <div className="mt-3 max-w-[66ch] space-y-3 text-[15px] leading-[1.68] text-[var(--text-primary)]">
                {summaryBlocks.map((block, index) => {
                  if (block.type === 'heading') {
                    return (
                      <h3
                        key={`heading-${index}`}
                        className="pt-1 text-xs font-semibold tracking-[0.03em] text-[var(--text-secondary)] uppercase"
                      >
                        {block.text}
                      </h3>
                    );
                  }
                  if (block.type === 'list') {
                    return (
                      <ul
                        key={`list-${index}`}
                        className="list-disc space-y-1.5 pl-4 text-[14.5px] leading-[1.65] text-[var(--text-primary)] marker:text-[var(--text-muted)]"
                      >
                        {block.items.map((item, itemIdx) => (
                          <li key={`item-${itemIdx}`}>{item}</li>
                        ))}
                      </ul>
                    );
                  }
                  return <p key={`para-${index}`}>{block.text}</p>;
                })}
              </div>
            </div>

            <div className="my-6 border-t border-[var(--border-subtle)]" />

            <div>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <h2 className="text-xs font-medium tracking-[0.04em] text-[var(--text-muted)] uppercase">
                    Список задач
                  </h2>
                  <span className="font-mono text-xs text-[var(--text-muted)] tabular-nums">
                    {checkedCount > 0
                      ? `${checkedCount} / ${totalTasks}`
                      : totalTasks}
                  </span>
                </div>

                {totalTasks > 0 ? (
                  <button
                    type="button"
                    onClick={() =>
                      handleCopy(
                        formatTasksAsMarkdown(result.tasks, checkedIndices),
                        'tasks'
                      )
                    }
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded px-1.5 py-0.5 text-xs font-medium text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                  >
                    {copiedTarget === 'tasks' ? (
                      <>
                        <Check
                          className="h-3 w-3 text-[var(--text-primary)]"
                          aria-hidden="true"
                        />
                        <span>Скопировано</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" aria-hidden="true" />
                        <span>Скопировать</span>
                      </>
                    )}
                  </button>
                ) : null}
              </div>

              {filterOptions.length > 0 ? (
                <div
                  className="mt-3 flex flex-wrap items-center gap-1.5"
                  role="group"
                  aria-label="Фильтр задач по ответственному"
                >
                  {filterOptions.map((option) => {
                    const isSelected = assigneeFilter === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() =>
                          setFilterState({
                            forResult: result,
                            value: option.value,
                          })
                        }
                        className={`cursor-pointer rounded-md border px-2 py-0.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${
                          isSelected
                            ? 'border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)]'
                            : 'border-transparent bg-[var(--bg-tint)] text-[var(--text-secondary)] hover:border-[var(--border-subtle)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {option.label}
                      </button>
                    );
                  })}
                </div>
              ) : null}

              <div className="mt-2">
                <TaskList
                  items={filteredTasks}
                  totalCount={totalTasks}
                  checkedIndices={checkedIndices}
                  onToggleTask={onToggleTask}
                />
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}
