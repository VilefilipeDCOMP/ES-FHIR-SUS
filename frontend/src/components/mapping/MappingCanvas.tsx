import type React from 'react';
import { Fragment, useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { RecursoFhir, RegraCampo, SentidoTipo } from '../../types/domain';
import type { CampoFhirSpec, CampoLegado, ResultadoAcaoLocal } from '../../types/ui';
import { AddLegacyField } from './AddLegacyField';
import { FieldActions } from './FieldActions';
import { ROTULOS_CONVERSAO } from './conversionLabels';
import {
  FHIR_CATALOG,
  normalizarCaminhoFhirParaCatalogo,
} from '../../data/fhirCatalog';
import { analisarCaminhoDestino, caminhoFhirAtendeRequisito } from '../../utils/mappingValidation';

interface LinhaSvg {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  regra: RegraCampo;
}

interface Props {
  recurso: RecursoFhir;
  sentido: SentidoTipo;
  camposLegado: CampoLegado[];
  camposFhir: CampoFhirSpec[];
  regras: RegraCampo[];
  onCriarConexao: (origem: string, destino: string, obrigatorio: boolean) => void;
  onSelecionarRegra: (regra: RegraCampo) => void;
  onAdicionarConstante: (destino: string, obrigatorio: boolean) => void;
  onAdicionarCampoLegado: (campo: CampoLegado) => ResultadoAcaoLocal;
  onMoverCampoLegado: (caminho: string, caminhoVizinho: string) => void;
}

function normalizarCaminhoLegado(caminho: string | undefined): string {
  if (!caminho) return '';
  const limpo = caminho.trim();
  if (limpo.startsWith('$.')) return limpo.slice(2);
  return limpo;
}

export const MappingCanvas: React.FC<Props> = ({
  recurso,
  sentido,
  camposLegado,
  camposFhir,
  regras,
  onCriarConexao,
  onSelecionarRegra,
  onAdicionarConstante,
  onAdicionarCampoLegado,
  onMoverCampoLegado,
}) => {
  const [buscaLegado, setBuscaLegado] = useState('');
  const [buscaFhir, setBuscaFhir] = useState('');
  const [regrasAbertas, setRegrasAbertas] = useState(true);
  const [origemSelecionada, setOrigemSelecionada] = useState<{
    lado: 'LEGADO' | 'FHIR';
    caminho: string;
    obrigatorio: boolean;
  } | null>(null);
  const [linhas, setLinhas] = useState<LinhaSvg[]>([]);

  const corredorRef = useRef<HTMLDivElement>(null);
  const rolagemLegadoRef = useRef<HTMLDivElement>(null);
  const rolagemFhirRef = useRef<HTMLDivElement>(null);
  const legadoRefs = useRef<Record<string, HTMLElement | null>>({});
  const fhirRefs = useRef<Record<string, HTMLElement | null>>({});
  const marcadorId = useId();
  const fhirNoDestino = sentido === 'LEGADO_PARA_FHIR';
  const ehObrigatorio = (caminho: string) => fhirNoDestino &&
    FHIR_CATALOG[recurso].requisitos.some((req) => caminhoFhirAtendeRequisito(caminho, req));
  const idLegendaObrigatoriedade = useId();
  const idConteudoRegras = useId();

  useEffect(() => {
    setOrigemSelecionada(null);
  }, [sentido, recurso]);

  const legadoFiltrado = camposLegado.filter((c) =>
    c.caminho.toLowerCase().includes(buscaLegado.toLowerCase())
  );
  const legadoMapeados = new Set(
    regras
      .map((r) =>
        sentido === 'LEGADO_PARA_FHIR'
          ? normalizarCaminhoLegado(r.tipoConversao === 'CONSTANTE' ? '' : r.caminhoOrigem)
          : normalizarCaminhoLegado(r.caminhoDestino)
      )
      .filter(Boolean)
  );
  const fhirMapeados = new Set(
    regras
      .map((r) =>
        sentido === 'LEGADO_PARA_FHIR'
          ? r.caminhoDestino.trim()
          : normalizarCaminhoFhirParaCatalogo(
              recurso,
              r.tipoConversao === 'CONSTANTE' ? '' : r.caminhoOrigem
            )
      )
      .filter(Boolean)
  );
  const camposFhirVisiveis = new Map(camposFhir.map((campo) => [campo.caminho, campo]));
  for (const caminho of fhirMapeados) {
    if (!camposFhirVisiveis.has(caminho) && analisarCaminhoDestino(caminho).ok) {
      camposFhirVisiveis.set(caminho, { caminho, descricao: '', tipo: '' });
    }
  }
  const fhirFiltrado = [...camposFhirVisiveis.values()].filter(
    (c) =>
      c.caminho.toLowerCase().includes(buscaFhir.toLowerCase()) ||
      c.descricao.toLowerCase().includes(buscaFhir.toLowerCase())
  );

  const recalcularLinhas = useCallback(() => {
    const corredor = corredorRef.current;
    const rolagemLegado = rolagemLegadoRef.current;
    const rolagemFhir = rolagemFhirRef.current;
    if (!corredor || !rolagemLegado || !rolagemFhir) return;
    const area = corredor.getBoundingClientRect();
    const janelaLegado = rolagemLegado.getBoundingClientRect();
    const janelaFhir = rolagemFhir.getBoundingClientRect();

    const novas: LinhaSvg[] = [];
    for (const [idx, regra] of regras.entries()) {
      if (regra.tipoConversao === 'CONSTANTE') continue;

      const chaveLegado =
        sentido === 'LEGADO_PARA_FHIR'
          ? normalizarCaminhoLegado(regra.caminhoOrigem)
          : normalizarCaminhoLegado(regra.caminhoDestino);
      const chaveFhir =
        sentido === 'LEGADO_PARA_FHIR'
          ? regra.caminhoDestino.trim()
          : normalizarCaminhoFhirParaCatalogo(recurso, regra.caminhoOrigem);

      const elLegado = legadoRefs.current[chaveLegado];
      const elFhir = fhirRefs.current[chaveFhir];
      if (!elLegado || !elFhir) continue;

      const rLegado = elLegado.getBoundingClientRect();
      const rFhir = elFhir.getBoundingClientRect();

      const centroLegado = rLegado.top + rLegado.height / 2;
      const centroFhir = rFhir.top + rFhir.height / 2;
      if (
        centroLegado < janelaLegado.top || centroLegado >= janelaLegado.bottom ||
        centroFhir < janelaFhir.top || centroFhir >= janelaFhir.bottom
      ) continue;

      const yLegado = centroLegado - area.top;
      const yFhir = centroFhir - area.top;

      novas.push({
        id: `${idx}:${regra.caminhoOrigem}->${regra.caminhoDestino}`,
        x1: 3,
        y1: fhirNoDestino ? yLegado : yFhir,
        x2: area.width - 3,
        y2: fhirNoDestino ? yFhir : yLegado,
        regra,
      });
    }
    setLinhas(novas);
  }, [fhirNoDestino, recurso, regras, sentido]);

  useLayoutEffect(() => {
    recalcularLinhas();
  }, [recalcularLinhas, buscaLegado, buscaFhir, camposLegado, camposFhir]);

  useEffect(() => {
    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(recalcularLinhas);
      for (const elemento of [corredorRef.current, rolagemLegadoRef.current, rolagemFhirRef.current]) {
        if (elemento) observer.observe(elemento);
      }
    }
    window.addEventListener('resize', recalcularLinhas);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', recalcularLinhas);
    };
  }, [recalcularLinhas]);

  const abrirDestino = (caminho: string, obrigatorio: boolean) => {
    const regra = regras.find((item) => item.caminhoDestino === caminho);
    if (regra) onSelecionarRegra(regra);
    else onAdicionarConstante(caminho, obrigatorio);
  };

  const handleCliqueLegado = (caminhoLegado: string) => {
    const dotPath = normalizarCaminhoLegado(caminhoLegado);
    if (sentido === 'LEGADO_PARA_FHIR') {
      const jsonPath = `$.${dotPath}`;
      setOrigemSelecionada((prev) =>
        prev?.caminho === jsonPath
          ? null
          : { lado: 'LEGADO', caminho: jsonPath, obrigatorio: false }
      );
    } else if (origemSelecionada?.lado === 'FHIR') {
      onCriarConexao(origemSelecionada.caminho, dotPath, origemSelecionada.obrigatorio);
      setOrigemSelecionada(null);
    } else {
      abrirDestino(dotPath, false);
    }
  };

  const handleCliqueFhir = (campo: CampoFhirSpec) => {
    const dotFhir = campo.caminho;
    const obg = ehObrigatorio(dotFhir);
    if (sentido === 'FHIR_PARA_LEGADO') {
      const jsonPathFhir = `$.${dotFhir}`;
      setOrigemSelecionada((prev) =>
        prev?.caminho === jsonPathFhir
          ? null
          : { lado: 'FHIR', caminho: jsonPathFhir, obrigatorio: obg }
      );
    } else if (origemSelecionada?.lado === 'LEGADO') {
      onCriarConexao(origemSelecionada.caminho, dotFhir, obg);
      setOrigemSelecionada(null);
    } else {
      abrirDestino(dotFhir, obg);
    }
  };

  const listaNome = sentido === 'LEGADO_PARA_FHIR' ? 'toFHIR' : 'toLegado';

  return (
    <div className="space-y-3">
      <div className="mapping-surface flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-[13px] text-slate-600">
        <div className="flex flex-wrap items-center gap-4">
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" /> Mapeado
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-slate-300" /> Não mapeado
          </span>
          {fhirNoDestino && <span id={idLegendaObrigatoriedade} className="font-medium text-red-700">* Campo obrigatório</span>}
        </div>
        <span className="font-semibold text-slate-800">{regras.length} conexões ativas</span>
      </div>

      <section className="mapping-surface">
        <h2 className="text-base font-semibold text-slate-900">
          <button
            type="button"
            aria-expanded={regrasAbertas}
            aria-controls={idConteudoRegras}
            onClick={() => setRegrasAbertas((abertas) => !abertas)}
            className="group flex w-full cursor-pointer items-center justify-between gap-2 rounded-[9px] p-3 text-left hover:bg-slate-50 sm:p-4"
          >
            <span className="flex min-w-0 flex-wrap items-center gap-2">
              <span>Regras configuradas em <code>{recurso}.{listaNome}</code></span>
              <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                {regras.length} {regras.length === 1 ? 'regra' : 'regras'}
              </span>
            </span>
            <span className="flex shrink-0 items-center gap-2 text-xs font-semibold text-slate-600">
              {regrasAbertas ? 'Recolher' : 'Expandir'}
              <span
                aria-hidden="true"
                className="size-2 rotate-45 border-r-2 border-b-2 border-current motion-safe:transition-transform group-aria-expanded:-rotate-135"
              />
            </span>
          </button>
        </h2>
        <div id={idConteudoRegras} hidden={!regrasAbertas} className="px-3 pb-3 sm:px-4 sm:pb-4">
          {regras.length === 0 ? (
            <p className="mapping-help">
              Nenhuma regra neste sentido.
            </p>
          ) : (
            <div className="grid gap-2 xl:grid-cols-2">
              {regras.map((regra, idx) => {
                const origemTexto =
                  regra.tipoConversao === 'CONSTANTE'
                    ? `"${regra.parametroConversao}"`
                    : regra.caminhoOrigem;
                const badgeColor =
                  regra.tipoConversao === 'DOMINIO'
                    ? 'bg-blue-50 text-blue-800'
                    : regra.tipoConversao === 'CONSTANTE'
                    ? 'bg-purple-50 text-purple-800'
                    : 'bg-emerald-50 text-emerald-800';
                return (
                  <button
                    key={`${idx}:${regra.tipoConversao}:${origemTexto}->${regra.caminhoDestino}`}
                    type="button"
                    onClick={() => onSelecionarRegra(regra)}
                    className="group flex min-w-0 cursor-pointer items-start justify-between gap-2 rounded-[10px] border border-slate-200 bg-white p-3 text-left shadow-[0_1px_2px_#0f172a0a] hover:border-blue-300 hover:bg-slate-50"
                  >
                    <span className="min-w-0 grow space-y-2">
                      <span className="flex flex-wrap items-center gap-1.5">
                        <span className={`rounded-md px-2 py-0.5 text-[13px] font-semibold ${badgeColor}`}>
                          {ROTULOS_CONVERSAO[regra.tipoConversao]}
                        </span>
                        {regra.tipoConversao === 'DOMINIO' && <code>{regra.parametroConversao}</code>}
                      </span>
                      <span className="flex flex-wrap items-baseline gap-1.5">
                        <code>{origemTexto}</code>
                        <span aria-hidden="true" className="text-slate-400">→</span>
                        <span className="sr-only">para</span>
                        <code className="font-semibold">{regra.caminhoDestino}</code>
                      </span>
                    </span>
                    <span aria-hidden="true" className="shrink-0 rounded-md px-1.5 py-0.5 text-[13px] font-semibold text-blue-700 group-hover:bg-blue-50">Editar</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>

      <div className="mapping-surface grid grid-cols-[minmax(0,1fr)_minmax(32px,12%)_minmax(0,1fr)] overflow-hidden">
        {(fhirNoDestino ? ['LEGADO', 'FHIR'] : ['FHIR', 'LEGADO']).map((coluna, indice) => {
          const posicao = indice === 0 ? 'col-start-1 border-r' : 'col-start-3 border-l';
          const papel = indice === 0 ? 'Origem' : 'Destino';
          return coluna === 'LEGADO' ? (
          <Fragment key={coluna}>
          <div className={`${posicao} row-start-1 space-y-2 border-b bg-slate-50 p-3`}>
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">JSON Legado</h3>
              <span className="rounded-md bg-slate-200 px-2 py-0.5 text-[13px] font-semibold text-slate-700">
                {papel}
              </span>
            </div>
            <input
              type="search"
              aria-label="Buscar campo legado"
              value={buscaLegado}
              onChange={(e) => setBuscaLegado(e.target.value)}
              placeholder="Buscar campo legado..."
              className="mapping-control w-full"
            />
            <AddLegacyField key={recurso} onAdicionar={(campo) => {
              const res = onAdicionarCampoLegado(campo);
              if (res.ok) setBuscaLegado('');
              return res;
            }} />
          </div>
          <div ref={rolagemLegadoRef} role="group" aria-label="Campos legados"
            className={`${posicao} row-start-2 max-h-[420px] space-y-1.5 overflow-y-auto p-2`}
            onScroll={recalcularLinhas}>
            {legadoFiltrado.length === 0 ? (
              <p className="mapping-help p-4 text-center">
                {buscaLegado ? 'Nenhum campo corresponde à busca.' : 'Adicione um campo ou carregue um JSON legado.'}
              </p>
            ) : (
              legadoFiltrado.map((campo, indiceCampo) => {
                const dotPath = normalizarCaminhoLegado(campo.caminho);
                const mapeado = legadoMapeados.has(dotPath);
                const selecionado =
                  origemSelecionada?.lado === 'LEGADO' &&
                  origemSelecionada.caminho === `$.${dotPath}`;
                return (
                  <div
                    key={campo.caminho}
                    className={`rounded border text-xs transition ${
                      selecionado
                        ? 'border-blue-600 bg-blue-50 ring-1 ring-blue-600'
                        : mapeado
                        ? 'border-emerald-300 bg-emerald-50/40'
                        : 'border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <button type="button" onClick={() => handleCliqueLegado(dotPath)}
                      aria-pressed={fhirNoDestino ? selecionado : undefined}
                      className="w-full rounded p-2.5 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-600">
                    <div ref={(el) => { legadoRefs.current[dotPath] = el; }}
                      className="flex flex-wrap items-center gap-1.5">
                      <code className="min-w-0 font-semibold">
                        {sentido === 'LEGADO_PARA_FHIR' ? `$.${dotPath}` : dotPath}
                      </code>
                      {campo.tipo && (
                        <span className="text-[13px] text-slate-600">
                          {campo.tipo}
                        </span>
                      )}
                    </div>
                    {campo.valorExemplo && <p className="mapping-help mt-1 break-words">Exemplo {campo.valorExemplo}</p>}
                    </button>
                    <FieldActions caminho={campo.caminho}
                      ordem={{
                        primeiro: indiceCampo === 0,
                        ultimo: indiceCampo === legadoFiltrado.length - 1,
                        onMover: (caminho, deslocamento) => {
                          const vizinho = legadoFiltrado[indiceCampo + deslocamento];
                          if (vizinho) onMoverCampoLegado(caminho, vizinho.caminho);
                        },
                      }}
                      onConstante={sentido === 'FHIR_PARA_LEGADO' && !mapeado
                        ? () => { setOrigemSelecionada(null); abrirDestino(dotPath, false); }
                        : undefined} />
                  </div>
                );
              })
            )}
          </div>
          </Fragment>
          ) : (
          <Fragment key={coluna}>
          <div className={`${posicao} row-start-1 space-y-2 border-b bg-slate-50 p-3`}>
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">Recurso FHIR R4</h3>
              <span className="rounded-md bg-slate-200 px-2 py-0.5 text-[13px] font-semibold text-slate-700">
                {papel}
              </span>
            </div>
            <input
              type="search"
              aria-label="Buscar campo FHIR"
              value={buscaFhir}
              onChange={(e) => setBuscaFhir(e.target.value)}
              placeholder="Buscar campo FHIR..."
              className="mapping-control w-full"
            />
          </div>
          <div ref={rolagemFhirRef} role="group" aria-label="Campos FHIR"
            className={`${posicao} row-start-2 max-h-[420px] space-y-1.5 overflow-y-auto p-2`}
            onScroll={recalcularLinhas}>
            {fhirFiltrado.map((campo) => {
              const dotFhir = campo.caminho;
              const mapeado = fhirMapeados.has(dotFhir);
              const obrigatorio = ehObrigatorio(dotFhir);
              const selecionado =
                origemSelecionada?.lado === 'FHIR' &&
                origemSelecionada.caminho === `$.${dotFhir}`;
              return (
                  <div
                  key={campo.caminho}
                  className={`rounded border text-xs transition ${
                    selecionado
                      ? 'border-blue-600 bg-blue-50 ring-1 ring-blue-600'
                      : mapeado
                      ? 'border-emerald-300 bg-emerald-50/40'
                      : obrigatorio
                      ? 'border-amber-300 bg-amber-50/40'
                      : 'border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <button
                    type="button"
                    title={campo.caminho}
                    aria-pressed={fhirNoDestino ? undefined : selecionado}
                    aria-describedby={obrigatorio ? idLegendaObrigatoriedade : undefined}
                    onClick={() => handleCliqueFhir(campo)}
                    className="w-full rounded p-2.5 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-600"
                  >
                    <div ref={(el) => { fhirRefs.current[dotFhir] = el; }} className="flex items-center gap-1.5">
                      <code className="min-w-0 font-semibold">
                        {fhirNoDestino ? dotFhir : `$.${dotFhir}`}
                      </code>
                      {obrigatorio && <span aria-hidden="true" className="shrink-0 font-semibold text-red-700">*</span>}
                    </div>
                  </button>
                  <FieldActions caminho={campo.caminho}
                    onConstante={sentido === 'LEGADO_PARA_FHIR' && !mapeado
                      ? () => { setOrigemSelecionada(null); abrirDestino(dotFhir, obrigatorio); }
                      : undefined} />
                </div>
              );
            })}
          </div>
          </Fragment>
          );
        })}
        <div className="col-start-2 row-start-1 border-b bg-slate-50" />
        <div ref={corredorRef} className="relative col-start-2 row-start-2 overflow-hidden bg-slate-50">
        <svg data-testid="conexoes-mapeamento" aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full">
          <defs>
            <marker
              id={marcadorId}
              viewBox="0 0 10 10"
              refX="9"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#475569" />
            </marker>
          </defs>
          {linhas.map((l) => {
            const cx = (l.x1 + l.x2) / 2;
            const d = `M ${l.x1} ${l.y1} C ${cx} ${l.y1}, ${cx} ${l.y2}, ${l.x2} ${l.y2}`;
            const ehDominio = l.regra.tipoConversao === 'DOMINIO';
            return (
              <g key={l.id} className="pointer-events-auto cursor-pointer group">
                <path
                  d={d}
                  fill="none"
                  stroke="transparent"
                  strokeWidth={14}
                  onClick={() => onSelecionarRegra(l.regra)}
                />
                <path
                  d={d}
                  fill="none"
                  stroke={ehDominio ? '#2563eb' : '#10b981'}
                  strokeWidth={2.5}
                  markerEnd={`url(#${marcadorId})`}
                  className="group-hover:stroke-indigo-700"
                  onClick={() => onSelecionarRegra(l.regra)}
                />
              </g>
            );
          })}
        </svg>
        </div>
      </div>
    </div>
  );
};
