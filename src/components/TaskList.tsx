import { Calendar, Check } from 'lucide-react';

import type { TaskItem } from '@/lib/schemas';

export interface IndexedTaskItem {
  task: TaskItem;
  originalIndex: number;
}

interface TaskListProps {
  items: IndexedTaskItem[];
  totalCount: number;
  checkedIndices: ReadonlySet<number>;
  onToggleTask: (originalIndex: number) => void;
}

export function TaskList({
  items,
  totalCount,
  checkedIndices,
  onToggleTask,
}: TaskListProps) {
  if (totalCount === 0) {
    return (
      <div className="border-l-2 border-[var(--border-strong)] py-1 pl-4">
        <p className="text-sm font-medium text-[var(--text-primary)]">
          Задач на встрече не зафиксировано
        </p>
        <p className="mt-1 max-w-[62ch] text-sm leading-[1.6] text-[var(--text-muted)]">
          В расшифровке не обнаружено явных поручений или договорённостей о
          действиях.
        </p>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <p className="py-3 text-sm text-[var(--text-muted)]">
        Нет задач по выбранному фильтру.
      </p>
    );
  }

  return (
    <ul className="divide-y divide-[var(--border-subtle)]">
      {items.map(({ task, originalIndex }) => {
        const isChecked = checkedIndices.has(originalIndex);
        return (
          <li
            key={`${task.title}-${originalIndex}`}
            className="py-3.5 first:pt-2"
          >
            <div className="flex items-start gap-3">
              <button
                type="button"
                role="checkbox"
                aria-checked={isChecked}
                aria-label={`Отметить задачу «${task.title}»`}
                onClick={() => onToggleTask(originalIndex)}
                className={`mt-1 flex h-4 w-4 shrink-0 cursor-pointer items-center justify-center rounded border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${
                  isChecked
                    ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-text)]'
                    : 'border-[var(--border-strong)] bg-[var(--bg-surface)] text-transparent hover:border-[var(--text-muted)]'
                }`}
              >
                <Check className="h-3 w-3" strokeWidth={2.5} aria-hidden="true" />
              </button>

              <div className="min-w-0 flex-1">
                <p
                  className={`max-w-[64ch] text-[14.5px] leading-[1.55] transition-colors ${
                    isChecked
                      ? 'text-[var(--text-strike)] line-through'
                      : 'text-[var(--text-primary)]'
                  }`}
                >
                  {task.title}
                </p>
                {task.assignee || task.deadline ? (
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    {task.assignee ? (
                      <span className="inline-flex items-center rounded bg-[var(--bg-tint)] px-2 py-0.5 text-xs font-medium text-[var(--text-secondary)]">
                        {task.assignee}
                      </span>
                    ) : null}
                    {task.deadline ? (
                      <span className="inline-flex items-center gap-1.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 font-mono text-xs text-[var(--text-secondary)]">
                        <Calendar
                          className="h-3 w-3 text-[var(--text-muted)]"
                          aria-hidden="true"
                        />
                        <span>{task.deadline}</span>
                      </span>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
