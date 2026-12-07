export default function Loading() {
  return (
    <div className="min-h-screen bg-[#f4f6f9] pb-28 animate-pulse">
      <header className="border-b border-slate-200 bg-white px-4 py-3.5 md:px-8">
        <div className="max-w-6xl mx-auto flex flex-col md:flex-row md:items-center md:justify-between gap-2.5">
          <div className="space-y-2">
            <div className="h-4 w-56 bg-slate-200 rounded-full" />
            <div className="h-6 w-72 bg-slate-200 rounded-lg" />
          </div>
          <div className="h-9 w-36 bg-slate-200 rounded-xl" />
        </div>
      </header>

      <main className="max-w-6xl mx-auto p-4 md:p-8 space-y-6">
        <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
          <div className="space-y-2">
            <div className="h-4 w-48 bg-slate-200 rounded" />
            <div className="h-7 w-80 bg-slate-200 rounded" />
            <div className="h-4 w-full max-w-xl bg-slate-100 rounded" />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="h-24 bg-slate-100 rounded-xl" />
            <div className="h-24 bg-slate-100 rounded-xl" />
            <div className="h-24 bg-slate-100 rounded-xl" />
            <div className="h-24 bg-slate-100 rounded-xl" />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
          <div className="h-5 w-64 bg-slate-200 rounded" />
          <div className="h-44 bg-slate-100 rounded-xl" />
        </div>
      </main>

      <nav className="fixed bottom-0 left-0 right-0 bg-white border-t border-slate-200 px-2 py-2">
        <div className="max-w-6xl mx-auto grid grid-cols-7 gap-2">
          {Array.from({ length: 7 }).map((_, idx) => (
            <div key={idx} className="h-12 bg-slate-100 rounded-xl" />
          ))}
        </div>
      </nav>
    </div>
  );
}