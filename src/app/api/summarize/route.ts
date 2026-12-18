import { NextResponse } from 'next/server';

import { LlmServiceError, summarizeTranscript } from '@/lib/llm';
import {
  checkRateLimit,
  getClientIp,
  RATE_LIMIT_MAX_REQUESTS,
} from '@/lib/rate-limit';
import {
  type ApiErrorResponse,
  SummarizeRequestSchema,
} from '@/lib/schemas';

export const runtime = 'nodejs';

const MAX_BODY_BYTES = 128 * 1024;

function buildHeaders(
  requestId: string,
  startedAt: number,
  remaining: number,
  extra?: Record<string, string>
): Record<string, string> {
  return {
    'X-Request-Id': requestId,
    'X-Processing-Time-Ms': String(Math.max(0, Date.now() - startedAt)),
    'X-RateLimit-Limit': String(RATE_LIMIT_MAX_REQUESTS),
    'X-RateLimit-Remaining': String(remaining),
    ...extra,
  };
}

function errorResponse(
  error: string,
  code: ApiErrorResponse['code'],
  status: number,
  headers: Record<string, string>
): NextResponse<ApiErrorResponse> {
  return NextResponse.json({ error, code }, { status, headers });
}

export async function POST(request: Request): Promise<NextResponse> {
  const requestId = crypto.randomUUID();
  const startedAt = Date.now();
  const clientIp = getClientIp(request);
  const rateLimit = checkRateLimit(clientIp);

  if (!rateLimit.allowed) {
    const headers = buildHeaders(requestId, startedAt, 0, {
      'Retry-After': String(rateLimit.retryAfterSeconds),
    });
    console.info('[summarize]', {
      requestId,
      status: 429,
      code: 'RATE_LIMIT',
      durationMs: Date.now() - startedAt,
    });
    return errorResponse(
      `Слишком много запросов. Повторите попытку через ${rateLimit.retryAfterSeconds} сек.`,
      'RATE_LIMIT',
      429,
      headers
    );
  }

  const contentLengthHeader = request.headers.get('content-length');
  if (contentLengthHeader) {
    const declaredBytes = Number(contentLengthHeader);
    if (Number.isFinite(declaredBytes) && declaredBytes > MAX_BODY_BYTES) {
      return errorResponse(
        'Размер запроса превышает допустимый предел',
        'VALIDATION_ERROR',
        413,
        buildHeaders(requestId, startedAt, rateLimit.remaining)
      );
    }
  }

  let rawBody: string;
  try {
    rawBody = await request.text();
  } catch {
    return errorResponse(
      'Некорректный формат запроса',
      'VALIDATION_ERROR',
      400,
      buildHeaders(requestId, startedAt, rateLimit.remaining)
    );
  }

  if (Buffer.byteLength(rawBody, 'utf8') > MAX_BODY_BYTES) {
    return errorResponse(
      'Размер запроса превышает допустимый предел',
      'VALIDATION_ERROR',
      413,
      buildHeaders(requestId, startedAt, rateLimit.remaining)
    );
  }

  let body: unknown;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return errorResponse(
      'Некорректный формат запроса',
      'VALIDATION_ERROR',
      400,
      buildHeaders(requestId, startedAt, rateLimit.remaining)
    );
  }

  const parsed = SummarizeRequestSchema.safeParse(body);
  if (!parsed.success) {
    const message =
      parsed.error.issues[0]?.message ?? 'Введите текст расшифровки встречи';
    return errorResponse(
      message,
      'VALIDATION_ERROR',
      400,
      buildHeaders(requestId, startedAt, rateLimit.remaining)
    );
  }

  try {
    const result = await summarizeTranscript(
      parsed.data.transcript,
      request.signal
    );
    const durationMs = Date.now() - startedAt;
    console.info('[summarize]', {
      requestId,
      status: 200,
      durationMs,
      inputChars: parsed.data.transcript.length,
      taskCount: result.tasks.length,
    });
    return NextResponse.json(result, {
      status: 200,
      headers: buildHeaders(requestId, startedAt, rateLimit.remaining),
    });
  } catch (error) {
    const durationMs = Date.now() - startedAt;

    if (error instanceof LlmServiceError) {
      console.warn('[summarize]', {
        requestId,
        status: error.status,
        code: error.code,
        durationMs,
      });
      return errorResponse(
        error.userMessage,
        error.code,
        error.status,
        buildHeaders(requestId, startedAt, rateLimit.remaining)
      );
    }

    console.error('[summarize] Unhandled route error', {
      requestId,
      durationMs,
      name: error instanceof Error ? error.name : 'UnknownError',
    });
    return errorResponse(
      'Внутренняя ошибка сервера. Попробуйте повторить запрос.',
      'UPSTREAM_ERROR',
      500,
      buildHeaders(requestId, startedAt, rateLimit.remaining)
    );
  }
}
