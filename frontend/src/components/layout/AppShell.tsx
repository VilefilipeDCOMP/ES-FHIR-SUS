import type React from 'react';
import type { IdentidadeUsuario } from '../../types/ui';

export type SecaoPlataforma = 'MAPEAMENTO' | 'AUDITORIA' | 'CONTAS';

interface Props {
  children: React.ReactNode;
  secaoAtiva?: SecaoPlataforma;
  onSelecionarSecao?: (secao: SecaoPlataforma) => void;
  identidade?: IdentidadeUsuario | null;
  onSair?: () => void;
}

export const AppShell: React.FC<Props> = ({
  children,
  secaoAtiva = 'MAPEAMENTO',
  onSelecionarSecao,
  identidade = null,
  onSair,
}) => {
  const tituloSecao =
    secaoAtiva === 'AUDITORIA'
      ? 'Auditoria de Configuração'
      : secaoAtiva === 'CONTAS'
      ? 'Gestão de Contas'
      : 'Mapeamento De-Para';

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-slate-900 lg:flex-row">
      <aside className="flex shrink-0 flex-col bg-slate-900 text-slate-200 lg:sticky lg:top-0 lg:h-dvh lg:w-60 lg:self-start lg:overflow-y-auto">
        <div className="border-b border-white/15 p-4 font-bold tracking-tight text-white">
          FHIR SUS+
        </div>
        <nav aria-label="Menu principal" className="flex flex-1 flex-wrap items-center gap-1 p-3 text-sm lg:block lg:space-y-1">
          {onSelecionarSecao ? (
            <>
              <button
                type="button"
                aria-current={secaoAtiva === 'MAPEAMENTO' ? 'page' : undefined}
                onClick={() => onSelecionarSecao('MAPEAMENTO')}
                className={`block w-full rounded-lg px-3 py-2 text-left font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-300 cursor-pointer ${
                  secaoAtiva === 'MAPEAMENTO'
                    ? 'bg-blue-700 text-white'
                    : 'text-slate-200 hover:bg-white/10'
                }`}
              >
                Mapeamento
              </button>
              <button
                type="button"
                aria-current={secaoAtiva === 'AUDITORIA' ? 'page' : undefined}
                onClick={() => onSelecionarSecao('AUDITORIA')}
                className={`block w-full rounded-lg px-3 py-2 text-left font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-300 cursor-pointer ${
                  secaoAtiva === 'AUDITORIA'
                    ? 'bg-blue-700 text-white'
                    : 'text-slate-200 hover:bg-white/10'
                }`}
              >
                Auditoria
              </button>
              {identidade?.papel === 'ADMINISTRADOR' && (
                <button
                  type="button"
                  aria-current={secaoAtiva === 'CONTAS' ? 'page' : undefined}
                  onClick={() => onSelecionarSecao('CONTAS')}
                  className={`block w-full rounded-lg px-3 py-2 text-left font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-300 cursor-pointer ${
                    secaoAtiva === 'CONTAS'
                      ? 'bg-blue-700 text-white'
                      : 'text-slate-200 hover:bg-white/10'
                  }`}
                >
                  Contas
                </button>
              )}
            </>
          ) : (
            <a
              href="#mapeamento"
              aria-current="page"
              className="block rounded-lg bg-blue-700 px-3 py-2 font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-300"
            >
              Mapeamento
            </a>
          )}

          <div
            aria-disabled="true"
            className="flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-slate-300 cursor-not-allowed select-none"
          >
            <span>Credenciais</span>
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
            <strong aria-current="page" className="font-semibold text-slate-900">{tituloSecao}</strong>
          </nav>

          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            {identidade ? (
              <>
                <span className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[13px] text-slate-700">
                  ambiente local, dados sintéticos
                </span>
                <span className="rounded-md border border-blue-200 bg-blue-50 px-2 py-1 text-xs font-semibold text-blue-800">
                  {identidade.papel}
                </span>
                <span className="rounded-md border border-slate-200 bg-slate-100 px-2.5 py-1 font-mono text-[13px] text-slate-800">
                  {identidade.usuario}
                </span>
                {onSair && (
                  <button
                    type="button"
                    onClick={onSair}
                    className="mapping-button min-h-8 px-2.5 py-1 text-xs"
                  >
                    Sair
                  </button>
                )}
              </>
            ) : (
              <>
                <span className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[13px] text-slate-700">
                  demo local, sem autenticação, dados sintéticos
                </span>
                <span className="rounded-md border border-slate-200 bg-slate-100 px-2.5 py-1 font-mono text-[13px] text-slate-800">
                  sistema-demo
                </span>
              </>
            )}
          </div>
        </header>

        <main id="mapeamento" className="mapping-workspace flex-1 space-y-4 p-4 sm:p-6">{children}</main>
      </div>
    </div>
  );
};
