export const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
export const RATE_LIMIT_MAX_REQUESTS = 10;
const MAX_TRACKED_IPS = 1000;

const requestLog = new Map<string, number[]>();

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export function getClientIp(request: Request): string {
  const headerOrder = [
    'x-vercel-forwarded-for',
    'cf-connecting-ip',
    'x-forwarded-for',
    'x-real-ip',
  ];

  for (const headerName of headerOrder) {
    const raw = request.headers.get(headerName);
    if (!raw) {
      continue;
    }
    const firstIp = raw.split(',')[0]?.trim();
    if (firstIp) {
      return firstIp;
    }
  }

  return 'unknown';
}

function pruneStaleEntries(now: number): void {
  const cutoff = now - RATE_LIMIT_WINDOW_MS;
  for (const [ip, timestamps] of requestLog.entries()) {
    const active = timestamps.filter((ts) => ts > cutoff);
    if (active.length === 0) {
      requestLog.delete(ip);
    } else {
      requestLog.set(ip, active);
    }
  }
}

export function resetRateLimitStore(): void {
  requestLog.clear();
}

export function checkRateLimit(
  key: string,
  now: number = Date.now()
): RateLimitResult {
  const cutoff = now - RATE_LIMIT_WINDOW_MS;

  if (!requestLog.has(key) && requestLog.size >= MAX_TRACKED_IPS) {
    pruneStaleEntries(now);
    if (requestLog.size >= MAX_TRACKED_IPS) {
      const oldestKey = requestLog.keys().next().value;
      if (oldestKey !== undefined) {
        requestLog.delete(oldestKey);
      }
    }
  }

  const existing = requestLog.get(key) ?? [];
  const active = existing.filter((ts) => ts > cutoff);

  if (active.length >= RATE_LIMIT_MAX_REQUESTS) {
    const oldestActive = active[0] ?? now;
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((oldestActive + RATE_LIMIT_WINDOW_MS - now) / 1000)
    );
    requestLog.set(key, active);
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds,
    };
  }

  active.push(now);
  requestLog.set(key, active);

  return {
    allowed: true,
    remaining: RATE_LIMIT_MAX_REQUESTS - active.length,
    retryAfterSeconds: 0,
  };
}
