import type React from 'react';

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-slate-900 lg:flex-row">
      <aside className="flex shrink-0 flex-col bg-slate-900 text-slate-200 lg:sticky lg:top-0 lg:h-dvh lg:w-60 lg:self-start lg:overflow-y-auto">
        <div className="border-b border-white/15 p-4 font-bold tracking-tight text-white">
          FHIR SUS+
        </div>
        <nav aria-label="Menu principal" className="flex flex-1 flex-wrap items-center gap-1 p-3 text-sm lg:block lg:space-y-1">
          <a
            href="#mapeamento"
            aria-current="page"
            className="block rounded-lg bg-blue-700 px-3 py-2 font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-300"
          >
            Mapeamento
          </a>

          <div
            aria-disabled="true"
            className="flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-slate-300 cursor-not-allowed select-none"
          >
            <span>Credenciais</span>
            <span className="rounded bg-white/12 px-1.5 py-0.5 text-[13px] font-medium text-slate-200">
              em breve
            </span>
          </div>

          <div
            aria-disabled="true"
            className="flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-slate-300 cursor-not-allowed select-none"
          >
            <span>Administradores</span>
            <span className="rounded bg-white/12 px-1.5 py-0.5 text-[13px] font-medium text-slate-200">
              em breve
            </span>
          </div>
        </nav>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3 sm:px-6">
          <nav aria-label="Localização" className="text-[13px] text-slate-600">
            Plataforma <span aria-hidden="true" className="mx-1">›</span>{' '}
            <strong aria-current="page" className="font-semibold text-slate-900">Mapeamento De-Para</strong>
          </nav>

          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <span className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[13px] text-slate-700">
              demo local, sem autenticação, dados sintéticos
            </span>
            <span className="rounded-md border border-slate-200 bg-slate-100 px-2.5 py-1 font-mono text-[13px] text-slate-800">
              sistema-demo
            </span>
          </div>
        </header>

        <main id="mapeamento" className="mapping-workspace flex-1 space-y-4 p-4 sm:p-6">{children}</main>
      </div>
    </div>
  );
};
