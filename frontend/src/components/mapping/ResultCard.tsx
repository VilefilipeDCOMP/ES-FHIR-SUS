import type React from 'react';
import type { RecursoFhir, SentidoTipo } from '../../types/domain';
import type { AlvoNavegacaoErro, ResultadoOperacao } from '../../types/ui';

interface Props {
  resultado: ResultadoOperacao;
  recursoAtual: RecursoFhir;
  sentidoAtual: SentidoTipo;
  onFechar: () => void;
  onLocalizarErro: (alvo: AlvoNavegacaoErro) => void;
}

export const ResultCard: React.FC<Props> = ({ resultado, recursoAtual, sentidoAtual, onFechar, onLocalizarErro }) => {
  const falhaInicializacao =
    resultado.acao !== 'REATIVAR'
      ? resultado.erros.find((erro) => erro.local === 'API /api/config/ativa')
      : undefined;
  const estiloStatus = falhaInicializacao ? 'bg-amber-50 text-amber-800'
    : resultado.sucesso ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-700';

  return (
    <section
      role="status"
      aria-live="polite"
      className="mapping-surface space-y-2 px-4 py-3"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-start gap-2.5">
          <span aria-hidden="true" className={`grid size-6 shrink-0 place-items-center rounded-md text-sm font-semibold ${estiloStatus}`}>
            {resultado.sucesso ? '✓' : '!'}
          </span>
          <div className="flex min-w-0 flex-wrap items-center gap-2 pt-0.5">
            <h3 className="text-sm font-semibold text-slate-900">
              {falhaInicializacao ? 'Modo offline · rascunho local em uso' : resultado.mensagemResumo}
            </h3>
            {resultado.acao === 'TESTAR' && resultado.origem && (
              <span
                className={`rounded-md border px-2 py-0.5 text-xs font-semibold ${
                  resultado.origem === 'PREVIA_LOCAL'
                    ? 'border-amber-200 bg-amber-50 text-amber-800'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                }`}
              >
                {resultado.origem === 'PREVIA_LOCAL' ? 'Prévia local' : 'Motor real'}
              </span>
            )}
          </div>
        </div>
        <button
          type="button"
          aria-label="Fechar alerta"
          onClick={onFechar}
          className="-my-1 grid size-8 shrink-0 place-items-center rounded-md text-xl leading-none text-slate-600 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-blue-600"
        >
          ×
        </button>
      </div>

      {falhaInicializacao ? (
        <p className="mapping-help pl-[34px]">
          <code>/api/config/ativa</code> · {falhaInicializacao.motivo}
        </p>
      ) : resultado.erros.length > 0 && (
        <ul className="space-y-1.5 pl-[34px] text-[13px] leading-relaxed text-red-800">
          {resultado.erros.map(({ local, motivo, alvo }, idx) => {
            const recursoAlvo = alvo?.recurso ?? recursoAtual;
            const sentidoAlvo = alvo?.sentido ?? sentidoAtual;
            const outroContexto = recursoAlvo !== recursoAtual || sentidoAlvo !== sentidoAtual;

            return (
              <li key={idx} className="flex flex-wrap items-center justify-between gap-2">
                <span className="min-w-0 wrap-break-word"><code>{local}</code> {motivo}</span>
                {alvo && outroContexto ? (
                  <button type="button" onClick={() => onLocalizarErro(alvo)} className="mapping-button text-blue-700">
                    Localizar no editor ({recursoAlvo} · {sentidoAlvo === 'FHIR_PARA_LEGADO' ? 'FHIR → Legado' : 'Legado → FHIR'})
                  </button>
                ) : (
                  alvo && resultado.acao === 'TESTAR' && alvo.indiceRegra !== undefined && (
                    <button type="button" onClick={() => onLocalizarErro(alvo)} className="mapping-button text-blue-700">
                      Abrir regra
                    </button>
                  )
                )}
              </li>
            );
          })}
        </ul>
      )}

      {resultado.avisos.length > 0 && (
        <ul className="space-y-1 pl-[34px] text-[13px] leading-relaxed text-amber-900">
          {resultado.avisos.map((av, idx) => (
            <li key={idx}>
              <strong>{av.local}</strong> · {av.motivo}
            </li>
          ))}
        </ul>
      )}

      {resultado.payloadSaida && (
        <details className="pl-[34px] text-[13px]">
          <summary className="cursor-pointer font-semibold text-blue-700">Ver saída convertida do teste</summary>
          <pre className="mt-2 overflow-x-auto rounded-md border border-slate-200 bg-slate-50 p-3 text-slate-900">
            {JSON.stringify(resultado.payloadSaida, null, 2)}
          </pre>
        </details>
      )}
    </section>
  );
};
