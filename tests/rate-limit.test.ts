import { beforeEach, describe, expect, it } from 'vitest';

import {
  checkRateLimit,
  getClientIp,
  RATE_LIMIT_MAX_REQUESTS,
  RATE_LIMIT_WINDOW_MS,
  resetRateLimitStore,
} from '@/lib/rate-limit';

describe('rate-limit', () => {
  beforeEach(() => {
    resetRateLimitStore();
  });

  it('allows up to MAX_REQUESTS and blocks the next within the window', () => {
    const t0 = 1_000_000;
    for (let i = 0; i < RATE_LIMIT_MAX_REQUESTS; i += 1) {
      const res = checkRateLimit('1.2.3.4', t0 + i * 100);
      expect(res.allowed).toBe(true);
      expect(res.remaining).toBe(RATE_LIMIT_MAX_REQUESTS - i - 1);
    }

    const blocked = checkRateLimit('1.2.3.4', t0 + 2000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
  });

  it('resets after the sliding window expires and isolates IPs', () => {
    const t0 = 1_000_000;
    for (let i = 0; i < RATE_LIMIT_MAX_REQUESTS; i += 1) {
      checkRateLimit('10.0.0.1', t0);
    }

    expect(checkRateLimit('10.0.0.2', t0).allowed).toBe(true);

    const afterWindow = checkRateLimit(
      '10.0.0.1',
      t0 + RATE_LIMIT_WINDOW_MS + 1
    );
    expect(afterWindow.allowed).toBe(true);
    expect(afterWindow.remaining).toBe(RATE_LIMIT_MAX_REQUESTS - 1);
  });

  it('extracts client IP from proxy headers in priority order', () => {
    const req = new Request('http://localhost/api/summarize', {
      headers: {
        'x-forwarded-for': '203.0.113.10, 70.41.3.18',
        'x-real-ip': '198.51.100.2',
      },
    });
    expect(getClientIp(req)).toBe('203.0.113.10');

    const vercelReq = new Request('http://localhost/api/summarize', {
      headers: {
        'x-vercel-forwarded-for': '198.51.100.77',
        'x-forwarded-for': '203.0.113.10',
      },
    });
    expect(getClientIp(vercelReq)).toBe('198.51.100.77');
  });
});
