import type { MeetingSummary, TaskItem } from '@/lib/schemas';

export type SummaryBlock =
  | { type: 'paragraph'; text: string }
  | { type: 'heading'; text: string }
  | { type: 'list'; items: string[] };

const SUPPORTED_EXTENSIONS = new Set(['txt', 'md', 'vtt', 'srt']);

export function isSupportedTranscriptFile(fileName: string): boolean {
  const ext = fileName.split('.').pop()?.trim().toLowerCase() ?? '';
  return SUPPORTED_EXTENSIONS.has(ext);
}

/**
 * Normalizes uploaded transcript files (.txt, .md, .vtt, .srt):
 * strips UTF-8 BOM, normalizes line endings, removes WebVTT/SRT cue numbers
 * and timestamp lines while keeping spoken text intact.
 */
export function cleanUploadedTranscript(raw: string, fileName: string): string {
  const normalized = raw.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const ext = fileName.split('.').pop()?.trim().toLowerCase() ?? '';

  if (ext !== 'vtt' && ext !== 'srt') {
    return normalized.trim();
  }

  const lines = normalized.split('\n');
  const kept: string[] = [];
  let skippingMetadataBlock = false;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? '';
    const trimmed = line.trim();

    if (ext === 'vtt' && i === 0 && /^WEBVTT\b/i.test(trimmed)) {
      continue;
    }

    if (
      ext === 'vtt' &&
      /^(?:NOTE|STYLE|REGION)\b/.test(trimmed)
    ) {
      skippingMetadataBlock = true;
      continue;
    }

    if (skippingMetadataBlock) {
      if (trimmed === '') {
        skippingMetadataBlock = false;
      }
      continue;
    }

    // Timestamp lines: "00:00:01.000 --> 00:00:04.000" or "00:01,000 --> 00:04,000"
    if (
      /^\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d{3})?\s*-->\s*\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d{3})?/.test(
        trimmed
      )
    ) {
      continue;
    }

    // Pure numeric SRT/VTT cue identifiers immediately before a timestamp line
    if (/^\d+$/.test(trimmed)) {
      const nextLine = (lines[i + 1] ?? '').trim();
      if (/-->/.test(nextLine)) {
        continue;
      }
    }

    // Convert WebVTT speaker tags (<v Name>Text) to "Name: Text" and strip formatting tags
    const cleanedLine = trimmed
      .replace(/<v(?:\.[^>\s]+)?\s+([^>]+)>/gi, '$1: ')
      .replace(/<\/?(?:v|c|b|i|u)(?:\.[^>]*)?>/gi, '')
      .trim();
    if (cleanedLine.length > 0) {
      kept.push(cleanedLine);
    } else if (kept.length > 0 && kept[kept.length - 1] !== '') {
      kept.push('');
    }
  }

  return kept.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

function isSectionHeading(line: string): boolean {
  return (
    line.endsWith(':') &&
    line.length <= 48 &&
    !line.startsWith('•') &&
    !line.startsWith('-')
  );
}

function stripBulletPrefix(line: string): string | null {
  if (line.startsWith('• ')) {
    return line.slice(2).trim();
  }
  if (line.startsWith('•')) {
    return line.slice(1).trim();
  }
  if (line.startsWith('- ')) {
    return line.slice(2).trim();
  }
  return null;
}

export function parseSummaryBlocks(summary: string): SummaryBlock[] {
  const lines = summary.replace(/\r\n?/g, '\n').split('\n');
  const blocks: SummaryBlock[] = [];
  let paragraphLines: string[] = [];
  let listItems: string[] = [];

  const flushParagraph = () => {
    if (paragraphLines.length > 0) {
      blocks.push({ type: 'paragraph', text: paragraphLines.join(' ') });
      paragraphLines = [];
    }
  };

  const flushList = () => {
    if (listItems.length > 0) {
      blocks.push({ type: 'list', items: listItems });
      listItems = [];
    }
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();

    if (trimmed.length === 0) {
      flushParagraph();
      flushList();
      continue;
    }

    const bulletText = stripBulletPrefix(trimmed);
    if (bulletText !== null) {
      flushParagraph();
      if (bulletText.length > 0) {
        listItems.push(bulletText);
      }
      continue;
    }

    if (isSectionHeading(trimmed)) {
      flushParagraph();
      flushList();
      blocks.push({ type: 'heading', text: trimmed.slice(0, -1) });
      continue;
    }

    flushList();
    paragraphLines.push(trimmed);
  }

  flushParagraph();
  flushList();

  return blocks;
}

export function formatSummaryAsMarkdown(summary: string): string {
  const blocks = parseSummaryBlocks(summary);
  if (blocks.length === 0) {
    return summary;
  }

  return blocks
    .map((block) => {
      if (block.type === 'heading') {
        return `### ${block.text}`;
      }
      if (block.type === 'list') {
        return block.items.map((item) => `- ${item}`).join('\n');
      }
      return block.text;
    })
    .join('\n\n');
}

export function formatTasksAsMarkdown(
  tasks: TaskItem[],
  checkedIndices: ReadonlySet<number> = new Set()
): string {
  if (tasks.length === 0) {
    return 'Задач на встрече не зафиксировано.';
  }

  const useCheckboxes = checkedIndices.size > 0;
  return tasks
    .map((task, index) => {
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
      return `${prefix}${task.title}${suffix}`;
    })
    .join('\n');
}

export function formatResultAsMarkdown(
  result: MeetingSummary,
  checkedIndices: ReadonlySet<number> = new Set()
): string {
  return [
    '## Краткое резюме',
    '',
    formatSummaryAsMarkdown(result.summary),
    '',
    '## Список задач',
    '',
    formatTasksAsMarkdown(result.tasks, checkedIndices),
  ].join('\n');
}
