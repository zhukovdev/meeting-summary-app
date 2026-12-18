import { describe, expect, it } from 'vitest';

import {
  cleanUploadedTranscript,
  formatResultAsMarkdown,
  formatTasksAsMarkdown,
  isSupportedTranscriptFile,
  parseSummaryBlocks,
} from '@/lib/transcript-utils';

describe('isSupportedTranscriptFile & cleanUploadedTranscript', () => {
  it('accepts txt, md, vtt, and srt extensions and rejects unsupported ones', () => {
    expect(isSupportedTranscriptFile('notes.txt')).toBe(true);
    expect(isSupportedTranscriptFile('meeting.MD')).toBe(true);
    expect(isSupportedTranscriptFile('zoom.vtt')).toBe(true);
    expect(isSupportedTranscriptFile('call.srt')).toBe(true);
    expect(isSupportedTranscriptFile('archive.zip')).toBe(false);
    expect(isSupportedTranscriptFile('audio.mp3')).toBe(false);
  });

  it('strips UTF-8 BOM and normalizes CRLF in txt files', () => {
    const raw = '\uFEFF  Аня подготовит макет.\r\nБорис проверит форму.\r\n  ';
    expect(cleanUploadedTranscript(raw, 'sync.txt')).toBe(
      'Аня подготовит макет.\nБорис проверит форму.'
    );
  });

  it('strips WebVTT header, cue numbers, timestamps, and inline tags', () => {
    const vtt = [
      'WEBVTT',
      '',
      '1',
      '00:00:01.000 --> 00:00:04.200',
      '<v Елена>По онбордингу макеты готовы.</v>',
      '',
      '2',
      '00:00:04.500 --> 00:00:07.000',
      'Дима: Попрошу Макса проверить после обеда.',
    ].join('\n');

    expect(cleanUploadedTranscript(vtt, 'zoom.vtt')).toBe(
      'Елена: По онбордингу макеты готовы.\n\nДима: Попрошу Макса проверить после обеда.'
    );
  });

  it('strips SRT cue indices and comma timestamps', () => {
    const srt = [
      '1',
      '00:00:01,000 --> 00:00:03,500',
      'Игорь: Табличку скинул в Slack.',
      '',
      '2',
      '00:00:04,000 --> 00:00:06,500',
      'Цифры нужны до среды, 14:00.',
    ].join('\n');

    expect(cleanUploadedTranscript(srt, 'call.srt')).toBe(
      'Игорь: Табличку скинул в Slack.\n\nЦифры нужны до среды, 14:00.'
    );
  });
});

describe('parseSummaryBlocks', () => {
  it('parses a simple single-paragraph summary cleanly', () => {
    expect(
      parseSummaryBlocks('Команда договорилась выпустить первую версию в пятницу.')
    ).toEqual([
      {
        type: 'paragraph',
        text: 'Команда договорилась выпустить первую версию в пятницу.',
      },
    ]);
  });

  it('parses structured summary with headings and bullet lists', () => {
    const summary = [
      'Участники обсудили релиз и текущие правки.',
      '',
      'Итоги и факты:',
      '• Елена отдала макеты в Figma.',
      '• Игорь скинул таблицу в Slack.',
      '',
      'Решения:',
      '• Перенести проверку на обед.',
    ].join('\n');

    expect(parseSummaryBlocks(summary)).toEqual([
      { type: 'paragraph', text: 'Участники обсудили релиз и текущие правки.' },
      { type: 'heading', text: 'Итоги и факты' },
      {
        type: 'list',
        items: [
          'Елена отдала макеты в Figma.',
          'Игорь скинул таблицу в Slack.',
        ],
      },
      { type: 'heading', text: 'Решения' },
      { type: 'list', items: ['Перенести проверку на обед.'] },
    ]);
  });
});

describe('markdown formatting', () => {
  it('formats structured summary and checked/unchecked tasks cleanly', () => {
    const tasks = [
      { title: 'Скинуть ссылку', assignee: 'Елена', deadline: null },
      { title: 'Внести цифры', assignee: null, deadline: 'до среды, 14:00' },
    ];

    expect(formatTasksAsMarkdown(tasks, new Set([0]))).toBe(
      '- [x] Скинуть ссылку (ответственный: Елена)\n- [ ] Внести цифры (срок: до среды, 14:00)'
    );

    const md = formatResultAsMarkdown({
      summary: 'Итог.\n\nИтоги и факты:\n• Пункт 1.',
      tasks,
    });

    expect(md).toContain('### Итоги и факты');
    expect(md).toContain('- Пункт 1.');
    expect(md).toContain('- Скинуть ссылку (ответственный: Елена)');
  });
});
