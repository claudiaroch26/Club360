"use client";

export default function Error({ error, reset }: { error: Error; reset: () => void }) {
  return (
    <div className="rounded-xl border border-tiger/50 bg-tiger/10 p-6">
      <h1 className="text-xl font-black">Something went wrong</h1>
      <p className="mt-2 text-sm text-white/80">
        The page could not load its data. This usually means the database settings are missing or the
        database views have not been installed yet.
      </p>
      <pre className="mt-3 overflow-x-auto text-xs text-steel">{error.message}</pre>
      <button onClick={reset} className="mt-4 rounded bg-tiger px-4 py-2 text-sm font-bold text-ink">
        Try again
      </button>
    </div>
  );
}
