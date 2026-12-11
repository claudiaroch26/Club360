export default function Home() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center px-6 text-center">
      <p className="text-sm font-semibold uppercase tracking-[0.3em] text-tiger">
        Madrid Tigers
      </p>
      <h1 className="mt-4 text-6xl font-black tracking-tight sm:text-8xl">
        CLUB<span className="text-tiger">360</span>
      </h1>
      <p className="mt-6 text-lg font-medium text-steel">
        One Club. One Fan. One Experience.
      </p>
      <div className="mt-10 rounded-full border border-tiger px-5 py-2 text-sm text-tiger">
        CRM under construction
      </div>
      <p className="mt-16 max-w-md text-xs text-steel">
        All data in this project is fictional and synthetic.
      </p>
    </main>
  );
}
