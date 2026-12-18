import { TranscriptWorkspace } from '@/components/TranscriptWorkspace';

export default function HomePage() {
  return (
    <div className="flex min-h-screen flex-col bg-[#FAF9F6]">
      <header className="border-b border-[#E7E5E0] bg-[#FAF9F6]">
        <div className="mx-auto max-w-6xl px-4 py-4 sm:px-6 sm:py-5 lg:px-8">
          <h1 className="whitespace-nowrap text-lg font-semibold tracking-[-0.02em] text-[#18181B]">
            Резюме встречи
          </h1>
          <p className="mt-0.5 text-sm text-[#78756E]">
            Краткое резюме и список задач из расшифровки
          </p>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-7 sm:px-6 sm:py-10 lg:px-8">
        <TranscriptWorkspace />
      </main>
    </div>
  );
}
