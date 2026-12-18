import { Calendar, Check } from 'lucide-react';

import type { TaskItem } from '@/lib/schemas';

interface TaskListProps {
  tasks: TaskItem[];
  checkedIndices: ReadonlySet<number>;
  onToggleTask: (index: number) => void;
}

export function TaskList({
  tasks,
  checkedIndices,
  onToggleTask,
}: TaskListProps) {
  if (tasks.length === 0) {
    return (
      <div className="border-l-2 border-[#D6D3CC] py-1 pl-4">
        <p className="text-sm font-medium text-[#18181B]">
          Задач на встрече не зафиксировано
        </p>
        <p className="mt-1 max-w-[62ch] text-sm leading-[1.6] text-[#78756E]">
          В расшифровке не обнаружено явных поручений или договорённостей о
          действиях.
        </p>
      </div>
    );
  }

  return (
    <ul className="divide-y divide-[#E7E5E0]">
      {tasks.map((task, index) => {
        const isChecked = checkedIndices.has(index);
        return (
          <li key={`${task.title}-${index}`} className="py-3.5 first:pt-2">
            <div className="flex items-start gap-3">
              <button
                type="button"
                role="checkbox"
                aria-checked={isChecked}
                aria-label={`Отметить задачу «${task.title}»`}
                onClick={() => onToggleTask(index)}
                className={`mt-1 flex h-4 w-4 shrink-0 cursor-pointer items-center justify-center rounded border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#18181B] ${
                  isChecked
                    ? 'border-[#18181B] bg-[#18181B] text-[#FAF9F6]'
                    : 'border-[#CFCBC2] bg-[#FFFFFF] text-transparent hover:border-[#78756E]'
                }`}
              >
                <Check className="h-3 w-3" strokeWidth={2.5} aria-hidden="true" />
              </button>

              <div className="min-w-0 flex-1">
                <p
                  className={`max-w-[64ch] text-[14.5px] leading-[1.55] transition-colors ${
                    isChecked
                      ? 'text-[#A1A1AA] line-through'
                      : 'text-[#18181B]'
                  }`}
                >
                  {task.title}
                </p>
                {task.assignee || task.deadline ? (
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    {task.assignee ? (
                      <span className="inline-flex items-center rounded bg-[#F2EFE9] px-2 py-0.5 text-xs font-medium text-[#3F3F46]">
                        {task.assignee}
                      </span>
                    ) : null}
                    {task.deadline ? (
                      <span className="inline-flex items-center gap-1.5 rounded border border-[#E7E5E0] bg-[#FFFFFF] px-2 py-0.5 font-mono text-xs text-[#52525B]">
                        <Calendar
                          className="h-3 w-3 text-[#78756E]"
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
