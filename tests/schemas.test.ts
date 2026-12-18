import { describe, expect, it } from 'vitest';

import {
  MAX_TRANSCRIPT_LENGTH,
  MeetingSummarySchema,
  SummarizeRequestSchema,
} from '@/lib/schemas';

describe('SummarizeRequestSchema', () => {
  it('rejects empty and whitespace-only transcripts', () => {
    expect(SummarizeRequestSchema.safeParse({ transcript: '' }).success).toBe(
      false
    );
    expect(
      SummarizeRequestSchema.safeParse({ transcript: '   \n\t  ' }).success
    ).toBe(false);
  });

  it('accepts boundary length of 25,000 characters after trimming', () => {
    const exact = `  ${'а'.repeat(MAX_TRANSCRIPT_LENGTH)}  `;
    const parsed = SummarizeRequestSchema.safeParse({ transcript: exact });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.transcript).toHaveLength(MAX_TRANSCRIPT_LENGTH);
    }
  });

  it('rejects transcripts longer than 25,000 characters after trimming', () => {
    const tooLong = 'а'.repeat(MAX_TRANSCRIPT_LENGTH + 1);
    const parsed = SummarizeRequestSchema.safeParse({ transcript: tooLong });
    expect(parsed.success).toBe(false);
  });
});

describe('MeetingSummarySchema', () => {
  it('accepts summary with tasks and nullable fields', () => {
    const parsed = MeetingSummarySchema.safeParse({
      summary: 'Команда договорилась выпустить первую версию в пятницу.',
      tasks: [
        { title: 'Подготовить макет', assignee: 'Аня', deadline: null },
        { title: 'Обновить тарифы', assignee: null, deadline: 'до среды' },
      ],
    });
    expect(parsed.success).toBe(true);
  });

  it('accepts summary with empty tasks array', () => {
    const parsed = MeetingSummarySchema.safeParse({
      summary: 'Провели статус-встречу без постановки новых задач.',
      tasks: [],
    });
    expect(parsed.success).toBe(true);
  });
});
