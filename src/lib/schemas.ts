import { z } from 'zod';

export const MAX_TRANSCRIPT_LENGTH = 25_000;

export const SummarizeRequestSchema = z.object({
  transcript: z
    .string()
    .transform((s) => s.trim())
    .pipe(
      z
        .string()
        .min(1, 'Введите текст расшифровки встречи')
        .max(
          MAX_TRANSCRIPT_LENGTH,
          'Текст слишком длинный (максимум 25 000 символов)'
        )
    ),
});

export const TaskItemSchema = z.object({
  title: z.string().min(1),
  assignee: z.string().min(1).nullable(),
  deadline: z.string().min(1).nullable(),
});

export const MeetingSummarySchema = z.object({
  summary: z.string().min(1),
  tasks: z.array(TaskItemSchema),
});

export const ApiErrorCodeSchema = z.enum([
  'VALIDATION_ERROR',
  'RATE_LIMIT',
  'TIMEOUT',
  'UPSTREAM_ERROR',
  'INVALID_RESPONSE',
]);

export const ApiErrorResponseSchema = z.object({
  error: z.string().min(1),
  code: ApiErrorCodeSchema,
});

export type SummarizeRequest = z.infer<typeof SummarizeRequestSchema>;
export type TaskItem = z.infer<typeof TaskItemSchema>;
export type MeetingSummary = z.infer<typeof MeetingSummarySchema>;
export type ApiErrorCode = z.infer<typeof ApiErrorCodeSchema>;
export type ApiErrorResponse = z.infer<typeof ApiErrorResponseSchema>;
