import { describe, expect, it } from 'vitest';

import {
  extractJsonObject,
  LlmServiceError,
  normalizeOptionalField,
  parseAndValidateSummary,
} from '@/lib/llm';

describe('extractJsonObject', () => {
  it('handles clean JSON directly', () => {
    const raw = '{"summary":"Итог","tasks":[]}';
    expect(extractJsonObject(raw)).toBe(raw);
  });

  it('extracts JSON from markdown code fences', () => {
    const raw = 'Вот результат:\n```json\n{"summary":"Итог","tasks":[]}\n```';
    expect(extractJsonObject(raw)).toBe('{"summary":"Итог","tasks":[]}');
  });

  it('extracts JSON wrapped in preamble/postamble while ignoring braces inside strings', () => {
    const raw =
      'Конечно! {"summary":"Обсудили {шаблон} и \\"релиз\\"","tasks":[{"title":"Проверить {JSON}","assignee":null,"deadline":null}]} Надеюсь, поможет.';
    const extracted = extractJsonObject(raw);
    expect(() => JSON.parse(extracted)).not.toThrow();
    expect(JSON.parse(extracted).summary).toBe('Обсудили {шаблон} и "релиз"');
  });
});

describe('normalizeOptionalField', () => {
  it('maps null-like placeholder strings to null', () => {
    for (const placeholder of [
      '',
      '   ',
      'null',
      'NULL',
      'Не указан',
      'не назначена',
      'N/A',
      '-',
      '—',
      'нет',
      'TBD',
    ]) {
      expect(normalizeOptionalField(placeholder)).toBeNull();
    }
  });

  it('maps generic ASR speaker labels to null while preserving real names and deadlines', () => {
    for (const label of [
      'Спикер 1',
      'спикер #2',
      'Speaker 3',
      'Участник 4',
      'Неизвестный спикер',
      'Unknown speaker',
    ]) {
      expect(normalizeOptionalField(label)).toBeNull();
    }

    expect(normalizeOptionalField('  Аня  ')).toBe('Аня');
    expect(normalizeOptionalField('Дима')).toBe('Дима');
    expect(normalizeOptionalField('до среды, 14:00')).toBe('до среды, 14:00');
  });
});

describe('parseAndValidateSummary', () => {
  it('parses fenced JSON, cleans placeholders, collapses extra newlines, and deduplicates tasks', () => {
    const raw = [
      '```json',
      JSON.stringify({
        summary: 'Первая строка.\n\n\n\nВторая строка.',
        tasks: [
          { title: 'Подготовить макет', assignee: 'Аня', deadline: 'не указан' },
          { title: 'подготовить макет', assignee: 'аня', deadline: null },
          { title: 'Проверить форму', assignee: 'Борис', deadline: '—' },
        ],
      }),
      '```',
    ].join('\n');

    const result = parseAndValidateSummary(raw);
    expect(result.summary).toBe('Первая строка.\n\nВторая строка.');
    expect(result.tasks).toEqual([
      { title: 'Подготовить макет', assignee: 'Аня', deadline: null },
      { title: 'Проверить форму', assignee: 'Борис', deadline: null },
    ]);
  });

  it('recovers from unescaped literal newlines inside JSON summary strings', () => {
    const raw = `{
  "summary": "Общий итог.

Итоги и факты:
• Пункт 1.",
  "tasks": []
}`;
    const result = parseAndValidateSummary(raw);
    expect(result.summary).toBe('Общий итог.\n\nИтоги и факты:\n• Пункт 1.');
    expect(result.tasks).toEqual([]);
  });

  it('throws LlmServiceError INVALID_RESPONSE on malformed or incomplete output', () => {
    expect(() => parseAndValidateSummary('')).toThrowError(LlmServiceError);
    expect(() => parseAndValidateSummary('не json')).toThrowError(LlmServiceError);

    try {
      parseAndValidateSummary('{"summary":"","tasks":[]}');
    } catch (err) {
      expect(err).toBeInstanceOf(LlmServiceError);
      expect((err as LlmServiceError).code).toBe('INVALID_RESPONSE');
      expect((err as LlmServiceError).status).toBe(502);
    }
  });
});
