import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/llm', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/llm')>();
  return {
    ...actual,
    summarizeTranscript: vi.fn().mockResolvedValue({
      summary: 'Команда договорилась выпустить первую версию в пятницу.',
      tasks: [{ title: 'Подготовить макет', assignee: 'Аня', deadline: null }],
    }),
  };
});

import { POST } from '@/app/api/summarize/route';
import { RATE_LIMIT_MAX_REQUESTS, resetRateLimitStore } from '@/lib/rate-limit';

function makeRequest(body: string, ip = '203.0.113.50'): Request {
  return new Request('http://localhost/api/summarize', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-forwarded-for': ip,
    },
    body,
  });
}

describe('POST /api/summarize', () => {
  beforeEach(() => {
    resetRateLimitStore();
  });

  it('rejects oversized body (>128KB) with 413 and observability headers', async () => {
    const hugeBody = JSON.stringify({ transcript: 'а'.repeat(140 * 1024) });
    const res = await POST(makeRequest(hugeBody));

    expect(res.status).toBe(413);
    expect(res.headers.get('X-Request-Id')).toBeTruthy();
    const json = await res.json();
    expect(json.code).toBe('VALIDATION_ERROR');
  });

  it('rejects invalid JSON and whitespace-only transcript with 400', async () => {
    const badJson = await POST(makeRequest('{bad'));
    expect(badJson.status).toBe(400);
    expect((await badJson.json()).code).toBe('VALIDATION_ERROR');

    const whitespace = await POST(makeRequest(JSON.stringify({ transcript: '   \n  ' })));
    expect(whitespace.status).toBe(400);
    expect((await whitespace.json()).code).toBe('VALIDATION_ERROR');
  });

  it('returns 200 with summary and rate-limit headers on valid input', async () => {
    const res = await POST(
      makeRequest(JSON.stringify({ transcript: 'Аня подготовит макет.' }))
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('X-Request-Id')).toBeTruthy();
    expect(res.headers.get('X-RateLimit-Limit')).toBe(
      String(RATE_LIMIT_MAX_REQUESTS)
    );
    expect(res.headers.get('X-RateLimit-Remaining')).toBe(
      String(RATE_LIMIT_MAX_REQUESTS - 1)
    );
    const json = await res.json();
    expect(json.tasks).toHaveLength(1);
  });

  it('enforces 429 RATE_LIMIT with Retry-After after 10 requests', async () => {
    for (let i = 0; i < RATE_LIMIT_MAX_REQUESTS; i += 1) {
      const ok = await POST(
        makeRequest(JSON.stringify({ transcript: 'Короткая заметка' }), '198.51.100.9')
      );
      expect(ok.status).toBe(200);
    }

    const limited = await POST(
      makeRequest(JSON.stringify({ transcript: 'Ещё раз' }), '198.51.100.9')
    );
    expect(limited.status).toBe(429);
    expect(limited.headers.get('Retry-After')).toBeTruthy();
    expect((await limited.json()).code).toBe('RATE_LIMIT');
  });
});
