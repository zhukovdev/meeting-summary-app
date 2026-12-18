'use client';

import { useEffect, useState } from 'react';
import { Check, Copy, Loader2, RotateCcw } from 'lucide-react';

import { TaskList } from '@/components/TaskList';
import type { ApiErrorCode, MeetingSummary } from '@/lib/schemas';

export type WorkspaceStatus = 'idle' | 'loading' | 'success' | 'error';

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

function formatResultAsMarkdown(
  result: MeetingSummary,
  checkedIndices: ReadonlySet<number>
): string {
  const lines = ['## Краткое резюме', '', result.summary, '', '## Список задач', ''];

  if (result.tasks.length === 0) {
    lines.push('Задач на встрече не зафиксировано.');
    return lines.join('\n');
  }

  const useCheckboxes = checkedIndices.size > 0;
  result.tasks.forEach((task, index) => {
    const meta: string[] = [];
    if (task.assignee) {
      meta.push(`ответственный: ${task.assignee}`);
    }
    if (task.deadline) {
      meta.push(`срок: ${task.deadline}`);
    }
    const suffix = meta.length > 0 ? ` (${meta.join(', ')})` : '';
    const prefix = useCheckboxes
      ? checkedIndices.has(index)
        ? '- [x] '
        : '- [ ] '
      : '- ';
    lines.push(`${prefix}${task.title}${suffix}`);
  });

  return lines.join('\n');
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
  const [copiedTarget, setCopiedTarget] = useState<'summary' | 'all' | null>(
    null
  );

  useEffect(() => {
    if (!copiedTarget) {
      return;
    }
    const timer = setTimeout(() => {
      setCopiedTarget(null);
    }, 2000);
    return () => clearTimeout(timer);
  }, [copiedTarget]);

  async function handleCopy(text: string, target: 'summary' | 'all') {
    const ok = await copyTextWithFallback(text);
    setCopiedTarget(ok ? target : null);
  }

  const checkedCount = checkedIndices.size;
  const totalTasks = result?.tasks.length ?? 0;

  return (
    <section aria-live="polite" className="flex min-h-[400px] flex-col">
      <div className="flex min-h-[28px] flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="text-xs font-medium tracking-[0.04em] text-[#78756E] uppercase">
            Результат
          </span>
          {status === 'loading' ? (
            <span className="font-mono text-xs text-[#78756E] tabular-nums">
              {formatSeconds(elapsedMs)}
            </span>
          ) : null}
          {status === 'success' && processingMs !== null ? (
            <span className="font-mono text-xs text-[#78756E] tabular-nums">
              · {formatSeconds(processingMs)}
            </span>
          ) : null}
          {status === 'success' && isStale ? (
            <span className="rounded border border-[#E0D8C3] bg-[#F5F2E8] px-2 py-0.5 font-mono text-[11px] text-[#6B5A32]">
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
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-[#E7E5E0] bg-[#FFFFFF] px-2.5 py-1 text-xs font-medium text-[#52525B] transition-colors hover:border-[#CFCBC2] hover:text-[#18181B] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#18181B]"
          >
            {copiedTarget === 'all' ? (
              <>
                <Check className="h-3.5 w-3.5 text-[#18181B]" aria-hidden="true" />
                <span>Скопировано</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5 text-[#78756E]" aria-hidden="true" />
                <span>Скопировать Markdown</span>
              </>
            )}
          </button>
        ) : null}
      </div>

      <div className="mt-4 flex flex-1 flex-col">
        {status === 'idle' ? (
          <div className="flex flex-1 flex-col pt-1">
            <h2 className="text-sm font-medium text-[#52525B]">
              Здесь появится разбор встречи
            </h2>
            <p className="mt-1.5 max-w-[54ch] text-sm leading-[1.6] text-[#78756E]">
              Вставьте текст расшифровки в поле ввода или выберите один из
              примеров — сервис выделит главные итоги и только явно
              поставленные задачи.
            </p>

            <div
              className="mt-8 space-y-6 select-none opacity-65"
              aria-hidden="true"
            >
              <div className="space-y-2.5">
                <div className="h-2.5 w-24 rounded-full bg-[#E7E5E0]" />
                <div className="h-3 w-full max-w-[52ch] rounded-full bg-[#ECE9E2]" />
                <div className="h-3 w-11/12 max-w-[46ch] rounded-full bg-[#ECE9E2]" />
                <div className="h-3 w-3/4 max-w-[34ch] rounded-full bg-[#ECE9E2]" />
              </div>

              <div className="border-t border-[#E7E5E0]" />

              <div className="space-y-3.5">
                <div className="h-2.5 w-20 rounded-full bg-[#E7E5E0]" />
                <div className="flex items-center gap-3">
                  <div className="h-4 w-4 rounded border border-[#DDD9D0]" />
                  <div className="h-3 w-2/3 max-w-[38ch] rounded-full bg-[#ECE9E2]" />
                </div>
                <div className="flex items-center gap-3">
                  <div className="h-4 w-4 rounded border border-[#DDD9D0]" />
                  <div className="h-3 w-1/2 max-w-[28ch] rounded-full bg-[#ECE9E2]" />
                </div>
              </div>
            </div>
          </div>
        ) : null}

        {status === 'loading' ? (
          <div className="space-y-6 pt-1">
            <div className="flex items-center gap-2.5 text-sm text-[#52525B]">
              <Loader2
                className="h-4 w-4 animate-spin text-[#78756E]"
                aria-hidden="true"
              />
              <span>Разбираем расшифровку…</span>
            </div>

            <div className="animate-pulse space-y-3" aria-hidden="true">
              <div className="h-3 w-28 rounded bg-[#ECE9E2]" />
              <div className="space-y-2.5">
                <div className="h-3.5 w-full rounded bg-[#ECE9E2]" />
                <div className="h-3.5 w-11/12 rounded bg-[#ECE9E2]" />
                <div className="h-3.5 w-3/4 rounded bg-[#ECE9E2]" />
              </div>
            </div>

            <div className="border-t border-[#E7E5E0]" aria-hidden="true" />

            <div className="animate-pulse space-y-3" aria-hidden="true">
              <div className="h-3 w-24 rounded bg-[#ECE9E2]" />
              <div className="divide-y divide-[#E7E5E0]">
                <div className="space-y-2 py-3.5 first:pt-1">
                  <div className="h-3.5 w-4/5 rounded bg-[#ECE9E2]" />
                  <div className="h-5 w-20 rounded bg-[#F2EFE9]" />
                </div>
                <div className="space-y-2 py-3.5">
                  <div className="h-3.5 w-2/3 rounded bg-[#ECE9E2]" />
                  <div className="h-5 w-24 rounded bg-[#F2EFE9]" />
                </div>
              </div>
            </div>
          </div>
        ) : null}

        {status === 'error' ? (
          <div className="pt-1">
            <div
              role="alert"
              className="rounded-lg border border-[#E8C5C1] bg-[#FDF4F3] p-4 sm:p-5"
            >
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-medium text-[#9B2C2C]">
                  Не удалось обработать расшифровку
                </h2>
                {errorCode ? (
                  <span className="rounded border border-[#E8C5C1] bg-[#FFFFFF] px-1.5 py-0.5 font-mono text-[10px] text-[#9B2C2C]">
                    {errorCode}
                  </span>
                ) : null}
              </div>
              <p className="mt-1.5 max-w-[64ch] text-sm leading-[1.6] text-[#9B2C2C]">
                {errorMessage ??
                  'Произошла ошибка при обращении к серверу. Попробуйте повторить попытку.'}
              </p>
              <p className="mt-2 text-xs text-[#78756E]">
                Введённый текст сохранён в поле ввода.
              </p>
              <button
                type="button"
                onClick={onRetry}
                className="mt-4 inline-flex cursor-pointer items-center gap-2 rounded-md border border-[#E8C5C1] bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#18181B] transition-colors hover:border-[#CFCBC2] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#18181B]"
              >
                <RotateCcw className="h-3.5 w-3.5 text-[#52525B]" aria-hidden="true" />
                <span>Повторить</span>
              </button>
            </div>
          </div>
        ) : null}

        {status === 'success' && result ? (
          <div className="pt-1">
            <div>
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xs font-medium tracking-[0.04em] text-[#78756E] uppercase">
                  Краткое резюме
                </h2>
                <button
                  type="button"
                  onClick={() => handleCopy(result.summary, 'summary')}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded px-1.5 py-0.5 text-xs font-medium text-[#78756E] transition-colors hover:text-[#18181B] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#18181B]"
                >
                  {copiedTarget === 'summary' ? (
                    <>
                      <Check className="h-3 w-3 text-[#18181B]" aria-hidden="true" />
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
              <p className="mt-3 max-w-[66ch] whitespace-pre-line text-[15px] leading-[1.7] text-[#18181B]">
                {result.summary}
              </p>
            </div>

            <div className="my-6 border-t border-[#E7E5E0]" />

            <div>
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xs font-medium tracking-[0.04em] text-[#78756E] uppercase">
                  Список задач
                </h2>
                <span className="font-mono text-xs text-[#78756E] tabular-nums">
                  {checkedCount > 0
                    ? `${checkedCount} / ${totalTasks}`
                    : totalTasks}
                </span>
              </div>
              <div className="mt-2">
                <TaskList
                  tasks={result.tasks}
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
