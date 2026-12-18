import { ThemeToggle } from '@/components/ThemeToggle';
import { TranscriptWorkspace } from '@/components/TranscriptWorkspace';

export default function HomePage() {
  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-canvas)]">
      <header className="border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-4 sm:px-6 sm:py-5 lg:px-8">
          <div className="min-w-0">
            <h1 className="whitespace-nowrap text-lg font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
              Резюме встречи
            </h1>
            <p className="mt-0.5 text-sm text-[var(--text-muted)]">
              Краткое резюме и список задач из расшифровки
            </p>
          </div>

          <ThemeToggle />
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-7 sm:px-6 sm:py-10 lg:px-8">
        <TranscriptWorkspace />
      </main>
    </div>
  );
}
