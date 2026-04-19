import { NewTranscriptionForm } from "@/components/new-form";

export default function NewPage() {
  return (
    <div className="flex flex-1 flex-col">
      <header className="flex h-16 items-center border-b border-[var(--overlay-1)] bg-background/60 backdrop-blur-xl px-6 sticky top-0 z-10">
        <h1 className="text-lg font-semibold tracking-tight">New transcription</h1>
      </header>
      <div className="flex-1 px-6 py-10">
        <div className="mx-auto max-w-2xl">
          <NewTranscriptionForm />
        </div>
      </div>
    </div>
  );
}
