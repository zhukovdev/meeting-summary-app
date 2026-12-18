'use client';

import { TRANSCRIPT_EXAMPLES, type TranscriptExample } from '@/lib/examples';

interface ExampleBarProps {
  disabled: boolean;
  activeExampleId: TranscriptExample['id'] | null;
  onSelectExample: (example: TranscriptExample) => void;
}

export function ExampleBar({
  disabled,
  activeExampleId,
  onSelectExample,
}: ExampleBarProps) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {TRANSCRIPT_EXAMPLES.map((example) => {
        const isActive = activeExampleId === example.id;
        return (
          <button
            key={example.id}
            type="button"
            disabled={disabled}
            aria-pressed={isActive}
            onClick={() => onSelectExample(example)}
            className={`cursor-pointer rounded-md border px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-50 ${
              isActive
                ? 'border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)]'
                : 'border-transparent bg-[var(--bg-tint)] text-[var(--text-secondary)] hover:border-[var(--border-subtle)] hover:text-[var(--text-primary)]'
            }`}
          >
            {example.label}
          </button>
        );
      })}
    </div>
  );
}
