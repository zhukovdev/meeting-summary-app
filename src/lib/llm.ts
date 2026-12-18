import OpenAI from 'openai';

import { getServerEnv } from '@/lib/env';
import { buildUserPrompt, SYSTEM_PROMPT } from '@/lib/prompt';
import {
  type ApiErrorCode,
  type MeetingSummary,
  MeetingSummarySchema,
} from '@/lib/schemas';

const LLM_TIMEOUT_MS = 35_000;
const MIN_BUDGET_FOR_RETRY_MS = 8_000;
const TRANSIENT_STATUS_CODES = new Set([429, 500, 502, 503, 504]);

const NULL_LIKE_STRINGS = new Set([
  'null',
  'none',
  'n/a',
  'na',
  '-',
  '—',
  '–',
  'нет',
  'отсутствует',
  'не указан',
  'не указано',
  'не указана',
  'не указаны',
  'не назначен',
  'не назначено',
  'не назначена',
  'не определен',
  'не определён',
  'не определено',
  'не определена',
  'unknown',
  'unspecified',
  'tbd',
]);

let cachedClientConfig: {
  apiKey: string;
  baseURL: string;
  client: OpenAI;
} | null = null;

function getOpenAIClient(apiKey: string, baseURL: string): OpenAI {
  if (
    cachedClientConfig &&
    cachedClientConfig.apiKey === apiKey &&
    cachedClientConfig.baseURL === baseURL
  ) {
    return cachedClientConfig.client;
  }

  const client = new OpenAI({
    apiKey,
    baseURL,
    maxRetries: 0,
  });

  cachedClientConfig = { apiKey, baseURL, client };
  return client;
}

export class LlmServiceError extends Error {
  readonly code: Extract<
    ApiErrorCode,
    'TIMEOUT' | 'UPSTREAM_ERROR' | 'INVALID_RESPONSE'
  >;
  readonly status: number;
  readonly userMessage: string;

  constructor(
    code: Extract<
      ApiErrorCode,
      'TIMEOUT' | 'UPSTREAM_ERROR' | 'INVALID_RESPONSE'
    >,
    status: number,
    userMessage: string
  ) {
    super(userMessage);
    this.name = 'LlmServiceError';
    this.code = code;
    this.status = status;
    this.userMessage = userMessage;
  }
}

export function extractJsonObject(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    return trimmed;
  }

  // Fast path: already a standalone JSON object
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return trimmed;
      }
    } catch {
      // Fall through to fence/brace extraction
    }
  }

  const fenceMatch = /```(?:json)?\s*([\s\S]*?)\s*```/i.exec(trimmed);
  if (fenceMatch?.[1]) {
    const fenced = fenceMatch[1].trim();
    if (fenced.startsWith('{')) {
      return fenced;
    }
  }

  // String-aware balanced brace scan for preamble/postamble tolerance
  let depth = 0;
  let startIndex = -1;
  let inString = false;
  let escaped = false;

  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed[i];

    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
      continue;
    }

    if (ch === '{') {
      if (depth === 0) {
        startIndex = i;
      }
      depth += 1;
    } else if (ch === '}' && depth > 0) {
      depth -= 1;
      if (depth === 0 && startIndex !== -1) {
        return trimmed.slice(startIndex, i + 1);
      }
    }
  }

  return trimmed;
}

const GENERIC_SPEAKER_LABEL_RE =
  /^(?:спикер|speaker|участник)\s*#?\d+$|^(?:неизвестный(?:\s+спикер)?|unknown(?:\s+speaker)?)$/i;

export function normalizeOptionalField(value: unknown): unknown {
  if (typeof value !== 'string') {
    return value;
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return null;
  }
  if (
    NULL_LIKE_STRINGS.has(trimmed.toLowerCase()) ||
    GENERIC_SPEAKER_LABEL_RE.test(trimmed)
  ) {
    return null;
  }
  return trimmed;
}

export function normalizeRawSummary(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return raw;
  }

  const record = raw as Record<string, unknown>;
  const normalizedSummary =
    typeof record.summary === 'string'
      ? record.summary.trim().replace(/\n{3,}/g, '\n\n')
      : record.summary;

  if (!Array.isArray(record.tasks)) {
    return {
      summary: normalizedSummary,
      tasks: record.tasks,
    };
  }

  const seenKeys = new Set<string>();
  const normalizedTasks: unknown[] = [];

  for (const item of record.tasks) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      normalizedTasks.push(item);
      continue;
    }

    const task = item as Record<string, unknown>;
    const title = typeof task.title === 'string' ? task.title.trim() : task.title;
    const assignee = normalizeOptionalField(task.assignee);
    const deadline = normalizeOptionalField(task.deadline);

    if (
      typeof title === 'string' &&
      (assignee === null || typeof assignee === 'string') &&
      (deadline === null || typeof deadline === 'string')
    ) {
      const dedupeKey = [
        title.toLowerCase(),
        (assignee ?? '').toLowerCase(),
        (deadline ?? '').toLowerCase(),
      ].join('\u0000');

      if (seenKeys.has(dedupeKey)) {
        continue;
      }
      seenKeys.add(dedupeKey);
    }

    normalizedTasks.push({
      title,
      assignee,
      deadline,
    });
  }

  return {
    summary: normalizedSummary,
    tasks: normalizedTasks,
  };
}

function escapeControlCharsInJsonStrings(raw: string): string {
  let result = '';
  let inString = false;
  let escaped = false;

  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i]!;

    if (inString) {
      if (escaped) {
        result += ch;
        escaped = false;
        continue;
      }
      if (ch === '\\') {
        result += ch;
        escaped = true;
        continue;
      }
      if (ch === '"') {
        result += ch;
        inString = false;
        continue;
      }
      if (ch === '\n') {
        result += '\\n';
        continue;
      }
      if (ch === '\r') {
        result += '\\r';
        continue;
      }
      if (ch === '\t') {
        result += '\\t';
        continue;
      }
      result += ch;
      continue;
    }

    if (ch === '"') {
      inString = true;
    }
    result += ch;
  }

  return result;
}

export function parseAndValidateSummary(rawContent: string): MeetingSummary {
  if (!rawContent || rawContent.trim().length === 0) {
    throw new LlmServiceError(
      'INVALID_RESPONSE',
      502,
      'Модель вернула пустой ответ. Попробуйте повторить запрос.'
    );
  }

  const extracted = extractJsonObject(rawContent);
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(extracted);
  } catch {
    try {
      parsedJson = JSON.parse(escapeControlCharsInJsonStrings(extracted));
    } catch {
      throw new LlmServiceError(
        'INVALID_RESPONSE',
        502,
        'Не удалось разобрать ответ модели. Попробуйте повторить запрос.'
      );
    }
  }

  const validated = MeetingSummarySchema.safeParse(
    normalizeRawSummary(parsedJson)
  );
  if (!validated.success) {
    throw new LlmServiceError(
      'INVALID_RESPONSE',
      502,
      'Ответ модели не соответствует ожидаемому формату. Попробуйте повторить запрос.'
    );
  }

  return validated.data;
}

function isTimeoutError(error: unknown, timedOut: boolean): boolean {
  if (timedOut) {
    return true;
  }
  if (
    error instanceof OpenAI.APIConnectionTimeoutError ||
    error instanceof OpenAI.APIUserAbortError
  ) {
    return true;
  }
  return error instanceof Error && error.name === 'AbortError';
}

function isTransientUpstreamError(error: unknown): boolean {
  if (error instanceof OpenAI.APIError) {
    return (
      typeof error.status === 'number' && TRANSIENT_STATUS_CODES.has(error.status)
    );
  }
  return error instanceof OpenAI.APIConnectionError;
}

function sleepWithSignal(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) {
    return Promise.reject(new DOMException('Aborted', 'AbortError'));
  }
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

export async function summarizeTranscript(
  transcript: string,
  callerSignal?: AbortSignal
): Promise<MeetingSummary> {
  let env;
  try {
    env = getServerEnv();
  } catch {
    throw new LlmServiceError(
      'UPSTREAM_ERROR',
      502,
      'Сервис временно не настроен. Проверьте переменные окружения на сервере.'
    );
  }

  const client = getOpenAIClient(env.LLM_API_KEY, env.LLM_BASE_URL);
  const controller = new AbortController();
  let timedOut = false;
  const startedAt = Date.now();

  const onCallerAbort = () => {
    controller.abort();
  };

  if (callerSignal) {
    if (callerSignal.aborted) {
      throw new LlmServiceError(
        'UPSTREAM_ERROR',
        499,
        'Запрос был отменён клиентом.'
      );
    }
    callerSignal.addEventListener('abort', onCallerAbort, { once: true });
  }

  const timeoutId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, LLM_TIMEOUT_MS);

  const userPrompt = buildUserPrompt(transcript);

  try {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const completion = await client.chat.completions.create(
          {
            model: env.LLM_MODEL,
            temperature: 0.1,
            response_format: { type: 'json_object' },
            messages: [
              { role: 'system', content: SYSTEM_PROMPT },
              { role: 'user', content: userPrompt },
            ],
          },
          { signal: controller.signal }
        );

        const rawContent = completion.choices[0]?.message?.content ?? '';
        return parseAndValidateSummary(rawContent);
      } catch (error) {
        if (error instanceof LlmServiceError) {
          throw error;
        }

        if (callerSignal?.aborted && !timedOut) {
          throw new LlmServiceError(
            'UPSTREAM_ERROR',
            499,
            'Запрос был отменён клиентом.'
          );
        }

        if (isTimeoutError(error, timedOut)) {
          throw new LlmServiceError(
            'TIMEOUT',
            504,
            'Превышено время ожидания ответа от модели. Попробуйте повторить запрос.'
          );
        }

        const remainingMs = LLM_TIMEOUT_MS - (Date.now() - startedAt);
        const canRetry =
          attempt === 0 &&
          remainingMs >= MIN_BUDGET_FOR_RETRY_MS &&
          isTransientUpstreamError(error);

        if (canRetry) {
          const jitterMs = 700 + Math.floor(Math.random() * 400);
          await sleepWithSignal(jitterMs, controller.signal);
          continue;
        }

        if (error instanceof OpenAI.APIError) {
          console.error('[summarize] Upstream LLM API error', {
            status: error.status ?? null,
            code: error.code ?? null,
          });
        } else {
          console.error('[summarize] Unexpected LLM request failure', {
            name: error instanceof Error ? error.name : 'UnknownError',
          });
        }

        throw new LlmServiceError(
          'UPSTREAM_ERROR',
          502,
          'Не удалось получить ответ от сервиса анализа. Попробуйте повторить запрос.'
        );
      }
    }

    throw new LlmServiceError(
      'UPSTREAM_ERROR',
      502,
      'Не удалось получить ответ от сервиса анализа. Попробуйте повторить запрос.'
    );
  } finally {
    clearTimeout(timeoutId);
    callerSignal?.removeEventListener('abort', onCallerAbort);
  }
}
