import { z } from 'zod';

const ServerEnvSchema = z.object({
  LLM_API_KEY: z.string().trim().min(1, 'LLM_API_KEY is required'),
  LLM_BASE_URL: z
    .string()
    .trim()
    .default('https://api.openai.com/v1')
    .refine((value) => {
      try {
        const parsed = new URL(value);
        return parsed.protocol === 'https:' || parsed.protocol === 'http:';
      } catch {
        return false;
      }
    }, 'LLM_BASE_URL must be a valid HTTP or HTTPS URL'),
  LLM_MODEL: z.string().trim().min(1).default('gpt-4.1'),
});

export type ServerEnv = z.infer<typeof ServerEnvSchema>;

/**
 * Validates server-side LLM configuration lazily at request time
 * so `next build` succeeds without runtime credentials present.
 */
export function getServerEnv(): ServerEnv {
  const parsed = ServerEnvSchema.safeParse({
    LLM_API_KEY: process.env.LLM_API_KEY,
    LLM_BASE_URL: process.env.LLM_BASE_URL || undefined,
    LLM_MODEL: process.env.LLM_MODEL || undefined,
  });

  if (!parsed.success) {
    const missingFields = parsed.error.issues
      .map((issue) => issue.path.join('.') || 'env')
      .join(', ');
    throw new Error(`Invalid server LLM configuration (${missingFields})`);
  }

  return parsed.data;
}
