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
            className={`cursor-pointer rounded-md border px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#18181B] disabled:cursor-not-allowed disabled:opacity-50 ${
              isActive
                ? 'border-[#CFCBC2] bg-[#FFFFFF] text-[#18181B]'
                : 'border-transparent bg-[#F2EFE9] text-[#52525B] hover:border-[#E7E5E0] hover:text-[#18181B]'
            }`}
          >
            {example.label}
          </button>
        );
      })}
    </div>
  );
}
