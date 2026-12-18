'use client';

import {
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
  type KeyboardEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Loader2, Upload } from 'lucide-react';

import { ExampleBar } from '@/components/ExampleBar';
import { ResultPanel, type WorkspaceStatus } from '@/components/ResultPanel';
import { TRANSCRIPT_EXAMPLES, type TranscriptExample } from '@/lib/examples';
import {
  type ApiErrorCode,
  ApiErrorResponseSchema,
  MAX_TRANSCRIPT_LENGTH,
  type MeetingSummary,
  MeetingSummarySchema,
} from '@/lib/schemas';
import {
  cleanUploadedTranscript,
  isSupportedTranscriptFile,
} from '@/lib/transcript-utils';

const MAX_UPLOAD_FILE_BYTES = 256 * 1024;

function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) {
    return 0;
  }
  return trimmed.split(/\s+/).length;
}

export function TranscriptWorkspace() {
  const [transcript, setTranscript] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [status, setStatus] = useState<WorkspaceStatus>('idle');
  const [result, setResult] = useState<MeetingSummary | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<ApiErrorCode | null>(null);
  const [analyzedTranscript, setAnalyzedTranscript] = useState<string | null>(
    null
  );
  const [processingMs, setProcessingMs] = useState<number | null>(null);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [checkedIndices, setCheckedIndices] = useState<Set<number>>(
    () => new Set()
  );
  const [isDraggingFile, setIsDraggingFile] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const resultContainerRef = useRef<HTMLDivElement | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const requestSeqRef = useRef(0);

  const isLoading = status === 'loading';
  const trimmedLength = transcript.trim().length;
  const charCount = transcript.length;
  const wordCount = useMemo(() => countWords(transcript), [transcript]);
  const isOverLimit = trimmedLength > MAX_TRANSCRIPT_LENGTH;

  const activeExampleId = useMemo(() => {
    const match = TRANSCRIPT_EXAMPLES.find(
      (example) => example.transcript === transcript
    );
    return match?.id ?? null;
  }, [transcript]);

  const isStale =
    status === 'success' &&
    analyzedTranscript !== null &&
    transcript.trim() !== analyzedTranscript;

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (!isLoading) {
      return;
    }
    const startedAt = Date.now();
    const interval = setInterval(() => {
      setElapsedMs(Date.now() - startedAt);
    }, 100);
    return () => clearInterval(interval);
  }, [isLoading]);

  function scrollResultIntoViewOnMobile() {
    if (
      typeof window !== 'undefined' &&
      window.innerWidth < 1024 &&
      resultContainerRef.current
    ) {
      resultContainerRef.current.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    }
  }

  function validateInput(value: string): string | null {
    const trimmed = value.trim();
    if (trimmed.length === 0) {
      return 'Введите текст расшифровки встречи — пустое сообщение не отправляется.';
    }
    if (trimmed.length > MAX_TRANSCRIPT_LENGTH) {
      return `Текст превышает ограничение в ${MAX_TRANSCRIPT_LENGTH.toLocaleString('ru-RU')} символов.`;
    }
    return null;
  }

  async function submitTranscript(rawValue: string) {
    if (isLoading) {
      return;
    }

    const clientError = validateInput(rawValue);
    if (clientError) {
      setValidationError(clientError);
      return;
    }

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;
    const seq = ++requestSeqRef.current;
    const startedAt = performance.now();

    setValidationError(null);
    setErrorMessage(null);
    setErrorCode(null);
    setElapsedMs(0);
    setStatus('loading');

    try {
      const response = await fetch('/api/summarize', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ transcript: rawValue }),
        signal: controller.signal,
      });

      let payload: unknown = null;
      try {
        payload = await response.json();
      } catch {
        payload = null;
      }

      if (seq !== requestSeqRef.current) {
        return;
      }

      if (!response.ok) {
        const parsedError = ApiErrorResponseSchema.safeParse(payload);
        setStatus('error');
        setErrorCode(parsedError.success ? parsedError.data.code : null);
        setErrorMessage(
          parsedError.success
            ? parsedError.data.error
            : 'Не удалось обработать запрос. Попробуйте повторить попытку.'
        );
        scrollResultIntoViewOnMobile();
        return;
      }

      const parsedSummary = MeetingSummarySchema.safeParse(payload);
      if (!parsedSummary.success) {
        setStatus('error');
        setErrorCode('INVALID_RESPONSE');
        setErrorMessage(
          'Сервер вернул некорректный формат данных. Попробуйте повторить попытку.'
        );
        scrollResultIntoViewOnMobile();
        return;
      }

      setResult(parsedSummary.data);
      setCheckedIndices(new Set());
      setAnalyzedTranscript(rawValue.trim());
      setProcessingMs(Math.round(performance.now() - startedAt));
      setStatus('success');
      scrollResultIntoViewOnMobile();
    } catch (error) {
      if (seq !== requestSeqRef.current) {
        return;
      }

      if (error instanceof DOMException && error.name === 'AbortError') {
        setStatus(result ? 'success' : 'idle');
        return;
      }

      setStatus('error');
      setErrorCode(null);
      setErrorMessage(
        'Ошибка сети. Проверьте подключение и повторите попытку — текст расшифровки сохранён.'
      );
      scrollResultIntoViewOnMobile();
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
    }
  }

  async function processUploadedFile(file: File) {
    if (isLoading) {
      return;
    }

    if (!isSupportedTranscriptFile(file.name)) {
      setValidationError(
        'Поддерживаются только текстовые файлы и субтитры: .txt, .md, .vtt, .srt.'
      );
      return;
    }

    if (file.size > MAX_UPLOAD_FILE_BYTES) {
      setValidationError('Файл слишком большой (максимум 256 КБ).');
      return;
    }

    try {
      const raw = await file.text();
      const cleaned = cleanUploadedTranscript(raw, file.name);

      if (cleaned.length === 0) {
        setValidationError('Выбранный файл не содержит текста расшифровки.');
        return;
      }

      setTranscript(cleaned);
      setErrorMessage(null);
      setErrorCode(null);
      if (status === 'error') {
        setStatus(result ? 'success' : 'idle');
      }

      if (cleaned.length > MAX_TRANSCRIPT_LENGTH) {
        setValidationError(
          `Текст из файла превышает ограничение в ${MAX_TRANSCRIPT_LENGTH.toLocaleString('ru-RU')} символов.`
        );
      } else {
        setValidationError(null);
      }
      textareaRef.current?.focus();
    } catch {
      setValidationError('Не удалось прочитать файл.');
    }
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) {
      void processUploadedFile(file);
    }
  }

  function handleDragOver(event: DragEvent<HTMLTextAreaElement>) {
    if (isLoading) {
      return;
    }
    if (event.dataTransfer.types.includes('Files')) {
      event.preventDefault();
      setIsDraggingFile(true);
    }
  }

  function handleDragLeave() {
    setIsDraggingFile(false);
  }

  function handleDrop(event: DragEvent<HTMLTextAreaElement>) {
    setIsDraggingFile(false);
    if (isLoading) {
      return;
    }
    const file = event.dataTransfer.files?.[0];
    if (file) {
      event.preventDefault();
      void processUploadedFile(file);
    }
  }

  function handleCancel() {
    abortControllerRef.current?.abort();
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submitTranscript(transcript);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Escape' && isLoading) {
      event.preventDefault();
      handleCancel();
      return;
    }
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault();
      void submitTranscript(transcript);
    }
  }

  function handleChange(value: string) {
    setTranscript(value);
    if (validationError) {
      setValidationError(null);
    }
  }

  function handleSelectExample(example: TranscriptExample) {
    setTranscript(example.transcript);
    setValidationError(null);
    setErrorMessage(null);
    setErrorCode(null);
    if (status === 'error') {
      setStatus(result ? 'success' : 'idle');
    }
    textareaRef.current?.focus();
  }

  function handleClear() {
    setTranscript('');
    setValidationError(null);
    setErrorMessage(null);
    setErrorCode(null);
    setResult(null);
    setAnalyzedTranscript(null);
    setProcessingMs(null);
    setCheckedIndices(new Set());
    setStatus('idle');
    textareaRef.current?.focus();
  }

  function handleToggleTask(index: number) {
    setCheckedIndices((prev) => {
      const next = new Set(prev);
      if (next.has(index)) {
        next.delete(index);
      } else {
        next.add(index);
      }
      return next;
    });
  }

  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,45fr)_minmax(0,55fr)] lg:gap-0">
      <form
        onSubmit={handleSubmit}
        noValidate
        className="flex flex-col lg:border-r lg:border-[var(--border-subtle)] lg:pr-10"
      >
        <div className="flex min-h-[28px] items-center justify-between gap-2">
          <label
            htmlFor="transcript-input"
            className="text-xs font-medium tracking-[0.04em] text-[var(--text-muted)] uppercase"
          >
            Расшифровка
          </label>
          <div className="flex items-center gap-3">
            {wordCount > 0 ? (
              <span className="hidden font-mono text-xs text-[var(--text-muted)] tabular-nums sm:inline">
                {wordCount.toLocaleString('ru-RU')} сл.
              </span>
            ) : null}
            <span
              className={`font-mono text-xs tabular-nums ${
                isOverLimit
                  ? 'text-[var(--error-text)]'
                  : 'text-[var(--text-muted)]'
              }`}
            >
              {charCount.toLocaleString('ru-RU')} /{' '}
              {MAX_TRANSCRIPT_LENGTH.toLocaleString('ru-RU')}
            </span>
            {transcript.length > 0 ? (
              <button
                type="button"
                disabled={isLoading}
                onClick={handleClear}
                className="cursor-pointer rounded px-1 py-0.5 text-xs text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-50"
              >
                Очистить
              </button>
            ) : null}
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <ExampleBar
            disabled={isLoading}
            activeExampleId={activeExampleId}
            onSelectExample={handleSelectExample}
          />

          <input
            ref={fileInputRef}
            type="file"
            accept=".txt,.md,.vtt,.srt,text/plain"
            onChange={handleFileChange}
            className="hidden"
            tabIndex={-1}
            aria-hidden="true"
          />
          <button
            type="button"
            disabled={isLoading}
            onClick={() => fileInputRef.current?.click()}
            title="Загрузить .txt, .md, .vtt или .srt"
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Upload
              className="h-3 w-3 text-[var(--text-muted)]"
              aria-hidden="true"
            />
            <span>Файл</span>
          </button>
        </div>

        <textarea
          ref={textareaRef}
          id="transcript-input"
          name="transcript"
          rows={14}
          value={transcript}
          disabled={isLoading}
          onChange={(e) => handleChange(e.target.value)}
          onKeyDown={handleKeyDown}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          aria-invalid={Boolean(validationError)}
          aria-describedby={validationError ? 'transcript-error' : undefined}
          placeholder="Вставьте сюда текст разговора, заметки или перетащите .txt / .vtt / .srt файл…"
          className={`mt-3 min-h-[320px] w-full resize-y rounded-lg border bg-[var(--bg-surface)] p-4 text-[14.5px] leading-[1.65] text-[var(--text-primary)] placeholder-[var(--text-placeholder)] shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition-colors focus:outline-none disabled:cursor-not-allowed disabled:bg-[var(--bg-disabled)] disabled:opacity-75 ${
            isDraggingFile
              ? 'border-dashed border-[var(--accent)] bg-[var(--bg-disabled)]'
              : validationError
                ? 'border-[var(--error-input-border)] focus:border-[var(--error-text)]'
                : 'border-[var(--border-subtle)] focus:border-[var(--accent)]'
          }`}
        />

        {validationError ? (
          <p
            id="transcript-error"
            role="alert"
            className="mt-2 text-xs leading-[1.5] text-[var(--error-text)]"
          >
            {validationError}
          </p>
        ) : null}

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
            <kbd className="kbd-cap">⌘</kbd>
            <kbd className="kbd-cap">↵</kbd>
            <span className="ml-1 hidden font-mono text-[11px] sm:inline">
              или Ctrl+Enter
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            {isLoading ? (
              <button
                type="button"
                onClick={handleCancel}
                className="cursor-pointer rounded-md px-2.5 py-2 text-xs font-medium text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
              >
                Отменить
              </button>
            ) : null}

            <button
              type="submit"
              disabled={isLoading}
              className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent-text)] transition-colors hover:bg-[var(--accent-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isLoading ? (
                <>
                  <Loader2
                    className="h-4 w-4 animate-spin"
                    aria-hidden="true"
                  />
                  <span>Разбираем…</span>
                </>
              ) : (
                <span>Создать резюме</span>
              )}
            </button>
          </div>
        </div>
      </form>

      <div
        ref={resultContainerRef}
        className="border-t border-[var(--border-subtle)] pt-8 lg:border-t-0 lg:pt-0 lg:pl-10"
      >
        <ResultPanel
          status={status}
          result={result}
          errorMessage={errorMessage}
          errorCode={errorCode}
          processingMs={processingMs}
          elapsedMs={elapsedMs}
          isStale={isStale}
          checkedIndices={checkedIndices}
          onToggleTask={handleToggleTask}
          onRetry={() => void submitTranscript(transcript)}
        />
      </div>
    </div>
  );
}
