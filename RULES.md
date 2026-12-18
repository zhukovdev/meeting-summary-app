# Project Rules & Engineering Standards — Meeting Summary App

## 1. Core Goal & Non-Negotiable Requirements
Build a production-clean web application that turns a raw meeting transcript into two clear blocks:
1. **Краткое резюме** (concise structured summary of decisions and context).
2. **Список задач** (explicitly stated action items only).

Strict flow: `Client -> Next.js Route Handler -> LLM API -> Client`.
API keys and provider credentials MUST stay strictly on the server. Never expose secrets via `NEXT_PUBLIC_*`.

## 2. Tech Stack & Project Structure
- **Framework:** Next.js (App Router), React, TypeScript (`strict: true`, no `any`).
- **Styling:** Tailwind CSS with explicit design tokens in `globals.css`.
- **Validation:** `zod` for request body, environment variables, and LLM output validation.
- **LLM Client:** Official `openai` SDK configured via env vars (`LLM_API_KEY`, `LLM_BASE_URL`, `LLM_MODEL`), so it works identically with OpenAI (`gpt-4.1` / `gpt-4o`) and DeepSeek (`deepseek-chat` via `https://api.deepseek.com`).

Keep the folder structure minimal and easy to explain on an interview:
```text
src/
  app/
    layout.tsx
    page.tsx
    globals.css
    api/
      summarize/
        route.ts
  components/
    TranscriptWorkspace.tsx
    ResultPanel.tsx
    TaskList.tsx
    ExampleBar.tsx
  lib/
    env.ts            # Zod validation for server env vars
    schemas.ts        # Shared Zod schemas & inferred TS types
    prompt.ts         # System & user prompt builders
    llm.ts            # Server-only LLM call with timeout & JSON parsing
    rate-limit.ts     # Simple IP-based sliding window limiter
    examples.ts       # 2 realistic Russian presets (with tasks + without tasks)
```

## 3. Data Contract & Anti-Hallucination Prompt Rules
Define strict Zod schemas in `src/lib/schemas.ts`:

```ts
export const SummarizeRequestSchema = z.object({
  transcript: z
    .string()
    .transform((s) => s.trim())
    .pipe(
      z
        .string()
        .min(1, 'Введите текст расшифровки встречи')
        .max(25000, 'Текст слишком длинный (максимум 25 000 символов)')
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
```

### Prompt Rules (Critical Edge Case)
The system prompt in `src/lib/prompt.ts` MUST enforce:
- Output strictly valid JSON matching `{ "summary": string, "tasks": [{ "title": string, "assignee": string | null, "deadline": string | null }] }`.
- Respond in the same language as the input transcript (default Russian).
- Zero fabrication: extract a task ONLY if an action item was actually agreed upon or assigned during the meeting. If no tasks were mentioned, return `"tasks": []`.
- No date bleed / no inferred deadlines (critical test case): if a general milestone or release date is mentioned (e.g. "выпускаем первую версию в пятницу"), keep it in `summary`, but DO NOT assign it as `deadline` to individual tasks unless the transcript explicitly states that the specific task is due on that date.
- No inferred assignees: set `assignee` to `null` unless a specific person or role is explicitly named for that task.
- Use `temperature: 0.1` and JSON mode (`response_format: { type: "json_object" }` or Structured Outputs when supported). Validate the parsed JSON with `MeetingSummarySchema.safeParse(...)`; if parsing fails, return a controlled server error.

## 4. API Security & Reliability (POST /api/summarize)
- Input validation: reject empty/whitespace-only or oversized (> 25 000 chars) payloads with `400` and a clear Russian error message.
- Rate limiting: simple in-memory IP-based rate limiter (e.g. 10 requests per 10 minutes per IP) returning `429` with a polite message. Document the serverless in-memory limitation honestly in `README.md`.
- Timeout: wrap the LLM call in `AbortController` (e.g. 30–40s timeout) and return `504` on timeout.
- Error mapping: never leak stack traces, raw provider payloads, or API keys to the client. Map failures into structured JSON `{ error: string, code: "VALIDATION_ERROR" | "RATE_LIMIT" | "TIMEOUT" | "UPSTREAM_ERROR" | "INVALID_RESPONSE" }`.
- No logging of secrets.

## 5. Design System — Zero AI Slop
The reviewers explicitly penalize generic AI-generated templates. Follow strict editorial minimalism:

### Explicitly Banned
- NO purple/pink/cyan neon gradients or glowing blurred blobs.
- NO glassmorphism (`backdrop-blur`, semi-transparent floating panels).
- NO sparkles, magic wands, robot icons, or "Powered by AI" marketing badges.
- NO fake SaaS hero sections, marketing slogans, feature grids, or pricing fluff.
- NO cluttered dashboards or bouncing animations.

### Visual Direction
- **Palette (Dark Titanium & Muted Plum Accent):**
  - Background: `#0D0E12`
  - Elevated surface: `#14161C`
  - Subtle input/card inset: `#101218`
  - Hairline borders: `#242833` (hover/focus: `#3A4052`)
  - Primary text: `#ECEEF2`
  - Secondary text: `#9097A6`
  - Muted text: `#636A79`
  - Primary action accent: solid muted deep violet `#4F3D7A` (hover `#5E4A8E`, text `#F4F5F8`) — flat, matte, zero glow.
  - Status tones: muted error border/bg (`#3D1E24` / `#F2B8C0`), subtle neutral badges for assignee/deadline.
- **Typography:** crisp sans-serif (`Inter` via `next/font/google`) + `JetBrains Mono` for metadata (character count, counters, timestamps). Clean visual hierarchy, generous line-height (`1.6`), max reading width `68ch`.
- **Layout:** focused two-column desktop workspace (`grid-cols-1 lg:grid-cols-12`, 5 cols input / 7 cols result) inside a centered container (`max-w-6xl`), collapsing cleanly into a single vertical flow on mobile. Top header is minimal: app title + one-line purpose, nothing else.

## 6. Required UI States & UX Details
Every single state below MUST be implemented and testable:
1. **Initial state:** clean textarea with clear placeholder, live character counter (`0 / 25 000`), and two subtle one-click preset buttons above/below the field:
   - «Пример: с задачами» (includes a general release date like Friday that must NOT leak into individual task deadlines).
   - «Пример: без задач» (discussion/status update with zero action items).
2. **Client-side empty/whitespace validation:** clicking Submit when empty or whitespace-only shows an inline validation hint under the textarea and does NOT send any network request.
3. **Loading state:** disable submit button, show a calm inline spinner + progress label («Разбираем расшифровку…») and a structured skeleton inside the result panel.
4. **Success (with tasks):**
   - Block 1: **Краткое резюме** with a one-click «Скопировать» button (shows brief «Скопировано» confirmation).
   - Block 2: **Список задач** — clean list where each item shows title, plus subtle pill tags for assignee and deadline ONLY when non-null (never render `"null"` or `"Не указан"` as noise unless clearly muted; omit absent metadata cleanly).
   - Copy-all Markdown button for pasting straight into Notion/Telegram.
5. **Success (no tasks):** render **Краткое резюме** normally, and inside **Список задач** show a calm explicit empty state: «Задач на встрече не зафиксировано» with a short clarifying line.
6. **Error state:** render a clear inline error banner inside the result area with a «Повторить» button that re-triggers the exact same request. CRITICAL: never clear or overwrite the user's text in the textarea on error.
7. **Keyboard shortcut:** `Cmd/Ctrl + Enter` submits the transcript.

## 7. Quality Gate Before Finishing
- Run `npm run lint`, `npx tsc --noEmit`, and `npm run build` with zero errors.
- Verify all 6 UI states manually (including empty input network tab check = 0 requests, error retry with preserved text, and the Friday release-date trap).
- Write a concise, honest `README.md` covering: setup, `.env.example`, stack & architecture decisions, prompt/validation rationale, current limitations (in-memory rate limit, single-turn length cap, no auth/history), and realistic next steps.
