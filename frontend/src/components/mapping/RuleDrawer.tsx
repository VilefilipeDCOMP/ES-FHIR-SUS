import type React from 'react';
import { useState } from 'react';
import { ROTULOS_CONVERSAO } from './conversionLabels';
import type {
  DominioValores,
  MapeamentoConfig,
  RecursoFhir,
  RegraCampo,
  SentidoTipo,
  TipoConversao,
  TipoConversaoAvancada,
} from '../../types/domain';
import type { LinhaTerminologiaUI, ResultadoAcaoLocal } from '../../types/ui';
import {
  detectarChavesDuplicadas,
  diagnosticarAderenciaRegraFhirR4,
  listarReferenciasDominio,
} from '../../utils/mappingValidation';
import {
  sintaxeJsonataValida,
  validarParametroTransformacao,
} from '../../utils/validarMapeamentoPorSentido';

interface Props {
  regra: RegraCampo;
  somenteConstante?: boolean;
  recurso: RecursoFhir;
  sentido: SentidoTipo;
  configRascunho: MapeamentoConfig;
  tabelaAtual?: DominioValores;
  onAplicar: (params: {
    regra: RegraCampo;
    caminhoDestinoOriginal?: string;
    tabela?: DominioValores;
    nomeDominioAnterior?: string;
    aplicarInversa: boolean;
  }) => ResultadoAcaoLocal;
  onExcluirDominio?: (nomeDominio: string) => ResultadoAcaoLocal;
  onRemover?: () => void;
  onCancelar: () => void;
}

export const RuleDrawer: React.FC<Props> = ({
  regra,
  somenteConstante = false,
  recurso,
  sentido,
  configRascunho,
  tabelaAtual,
  onAplicar,
  onExcluirDominio,
  onRemover,
  onCancelar,
}) => {
  const [tipoConversao, setTipoConversao] = useState<TipoConversao | TipoConversaoAvancada>(
    regra.tipoConversao
  );
  const [caminhoOrigem, setCaminhoOrigem] = useState<string>(
    regra.tipoConversao === 'CONSTANTE' ? '' : regra.caminhoOrigem
  );
  const [caminhoDestino, setCaminhoDestino] = useState<string>(regra.caminhoDestino);
  const [obrigatorio, setObrigatorio] = useState<boolean>(regra.obrigatorio);
  const [condicaoObrigatoriedade, setCondicaoObrigatoriedade] = useState<string>(
    regra.condicaoObrigatoriedade ?? ''
  );
  const [valorConstante, setValorConstante] = useState<string>(
    regra.tipoConversao === 'CONSTANTE' ? regra.parametroConversao : ''
  );
  const [parametroTransformacao, setParametroTransformacao] = useState<string>(
    regra.tipoConversao === 'TRANSFORMACAO' ? regra.parametroConversao : 'apenas_numeros'
  );
  const [parametroExpressao, setParametroExpressao] = useState<string>(
    regra.tipoConversao === 'EXPRESSAO' ? regra.parametroConversao : ''
  );

  const dominioInicialNome =
    tabelaAtual?.nome ??
    (regra.tipoConversao === 'DOMINIO' && regra.parametroConversao
      ? regra.parametroConversao
      : `dom_${regra.caminhoDestino.replace(/[^a-zA-Z0-9]/g, '_').toLowerCase()}`);

  const [dominioOriginalNome, setDominioOriginalNome] = useState<string | undefined>(
    tabelaAtual?.nome
  );
  const [nomeTabela, setNomeTabela] = useState<string>(dominioInicialNome);
  const [linhas, setLinhas] = useState<LinhaTerminologiaUI[]>(() => {
    if (!tabelaAtual || Object.keys(tabelaAtual.equivalencia).length === 0) {
      return [{ id: crypto.randomUUID(), valorLegado: '', codigoFhir: '', rotulo: '' }];
    }
    return Object.entries(tabelaAtual.equivalencia).map(([k, v]) => ({
      id: crypto.randomUUID(),
      valorLegado: k,
      codigoFhir: v,
      rotulo: '',
    }));
  });
  const [aplicarInversa, setAplicarInversa] = useState(false);
  const [erroLocal, setErroLocal] = useState<string | null>(null);
  const [mensagemInfo, setMensagemInfo] = useState<string | null>(null);

  const referenciasDominio = dominioOriginalNome
    ? listarReferenciasDominio(configRascunho, dominioOriginalNome)
    : [];

  const carregarDominioExistente = (nomeSelecionado: string) => {
    setErroLocal(null);
    setMensagemInfo(null);
    if (nomeSelecionado === '__NOVO__') {
      const novoNome = `dom_${caminhoDestino.replace(/[^a-zA-Z0-9]/g, '_').toLowerCase() || 'novo'}`;
      setDominioOriginalNome(undefined);
      setNomeTabela(novoNome);
      setLinhas([{ id: crypto.randomUUID(), valorLegado: '', codigoFhir: '', rotulo: '' }]);
      return;
    }
    const existente = configRascunho.dominios.find((d) => d.nome === nomeSelecionado);
    if (existente) {
      setDominioOriginalNome(existente.nome);
      setNomeTabela(existente.nome);
      setLinhas(
        Object.entries(existente.equivalencia).map(([k, v]) => ({
          id: crypto.randomUUID(),
          valorLegado: k,
          codigoFhir: v,
          rotulo: '',
        }))
      );
    }
  };

  const handleAplicar = () => {
    setErroLocal(null);
    setMensagemInfo(null);

    const destTrim = caminhoDestino.trim();
    if (!destTrim) {
      setErroLocal('O caminho de destino é obrigatório.');
      return;
    }

    const condicaoTrim = condicaoObrigatoriedade.trim();
    if (condicaoTrim && !sintaxeJsonataValida(condicaoTrim)) {
      setErroLocal('Sintaxe JSONata inválida na condição de obrigatoriedade.');
      return;
    }
    const campoCondicao = condicaoTrim ? { condicaoObrigatoriedade: condicaoTrim } : {};

    if (tipoConversao === 'CONSTANTE') {
      if (!valorConstante || valorConstante.trim() === '') {
        setErroLocal('Informe o texto literal do parâmetro em CONSTANTE.');
        return;
      }
      // Em CONSTANTE, caminhoOrigem é omitido do JSON enviado e o valor permanece sempre string
      const res = onAplicar({
        regra: {
          tipoConversao: 'CONSTANTE',
          caminhoDestino: destTrim,
          parametroConversao: String(valorConstante),
          obrigatorio,
          ...campoCondicao,
        },
        caminhoDestinoOriginal: regra.caminhoDestino,
        aplicarInversa: false,
      });
      if (!res.ok) setErroLocal(res.erro);
      return;
    }

    const origTrim = caminhoOrigem.trim();
    if (!origTrim) {
      setErroLocal('O caminho de origem é obrigatório, exceto em CONSTANTE.');
      return;
    }

    if (tipoConversao === 'DIRETA') {
      // Ao trocar de domínio/constante para direta, limpa o parâmetro antigo e envia null
      const res = onAplicar({
        regra: {
          tipoConversao: 'DIRETA',
          caminhoOrigem: origTrim,
          caminhoDestino: destTrim,
          parametroConversao: null,
          obrigatorio,
          ...campoCondicao,
        },
        caminhoDestinoOriginal: regra.caminhoDestino,
        aplicarInversa: !condicaoTrim && aplicarInversa,
      });
      if (!res.ok) setErroLocal(res.erro);
      return;
    }

    if (tipoConversao === 'TRANSFORMACAO') {
      const erroTransformacao = validarParametroTransformacao(parametroTransformacao);
      if (erroTransformacao) {
        setErroLocal(erroTransformacao);
        return;
      }
      const res = onAplicar({
        regra: {
          tipoConversao: 'TRANSFORMACAO',
          caminhoOrigem: origTrim,
          caminhoDestino: destTrim,
          parametroConversao: parametroTransformacao.trim(),
          obrigatorio,
          ...campoCondicao,
        },
        caminhoDestinoOriginal: regra.caminhoDestino,
        aplicarInversa: false,
      });
      if (!res.ok) setErroLocal(res.erro);
      return;
    }

    if (tipoConversao === 'EXPRESSAO') {
      const expressaoTrim = parametroExpressao.trim();
      if (!expressaoTrim || !sintaxeJsonataValida(expressaoTrim)) {
        setErroLocal('Informe uma expressão JSONata válida.');
        return;
      }
      const res = onAplicar({
        regra: {
          tipoConversao: 'EXPRESSAO',
          caminhoOrigem: origTrim,
          caminhoDestino: destTrim,
          parametroConversao: expressaoTrim,
          obrigatorio,
          ...campoCondicao,
        },
        caminhoDestinoOriginal: regra.caminhoDestino,
        aplicarInversa: false,
      });
      if (!res.ok) setErroLocal(res.erro);
      return;
    }

    // DOMINIO: valida chaves duplicadas ANTES de montar o objeto equivalencia
    const linhasPreenchidas = linhas.filter(
      (l) => l.valorLegado.trim() !== '' || l.codigoFhir.trim() !== ''
    );
    const linhaIncompleta = linhasPreenchidas.some(
      (l) => l.valorLegado.trim() === '' || l.codigoFhir.trim() === ''
    );
    if (linhaIncompleta) {
      setErroLocal(
        'Preencha tanto o código de origem quanto o código de destino em todas as linhas da tabela.'
      );
      return;
    }

    if (!nomeTabela.trim() || linhasPreenchidas.length === 0) {
      setErroLocal(
        'Informe o nome da tabela de domínio e pelo menos um par (código de origem -> código de destino).'
      );
      return;
    }

    const duplicadas = detectarChavesDuplicadas(linhasPreenchidas);
    if (duplicadas.length > 0) {
      setErroLocal(
        `Valores de origem duplicados na tabela: [${duplicadas.join(', ')}]. Cada código de origem deve aparecer uma única vez.`
      );
      return;
    }

    const equivalencia: Record<string, string> = {};
    for (const l of linhasPreenchidas) {
      equivalencia[l.valorLegado.trim()] = l.codigoFhir.trim();
    }

    const res = onAplicar({
      regra: {
        tipoConversao: 'DOMINIO',
        caminhoOrigem: origTrim,
        caminhoDestino: destTrim,
        parametroConversao: nomeTabela.trim(),
        obrigatorio,
        ...campoCondicao,
      },
      caminhoDestinoOriginal: regra.caminhoDestino,
      tabela: { nome: nomeTabela.trim(), equivalencia },
      nomeDominioAnterior: dominioOriginalNome,
      aplicarInversa: !condicaoTrim && aplicarInversa,
    });
    if (!res.ok) setErroLocal(res.erro);
  };

  const handleExcluirDominio = () => {
    if (!dominioOriginalNome || !onExcluirDominio) return;
    setErroLocal(null);
    const res = onExcluirDominio(dominioOriginalNome);
    if (!res.ok) {
      setErroLocal(res.erro);
    } else {
      setDominioOriginalNome(undefined);
      setMensagemInfo(`Domínio "${dominioOriginalNome}" removido do rascunho.`);
    }
  };

  const exemploOrigemPlaceholder =
    tipoConversao === 'EXPRESSAO'
      ? '$'
      : sentido === 'FHIR_PARA_LEGADO'
      ? '$.identifier[0].value'
      : '$.resultado';
  const exemploDestinoPlaceholder =
    sentido === 'FHIR_PARA_LEGADO' ? 'numeroPedido' : 'valueQuantity.value';

  const modoTransformacao =
    parametroTransformacao.trim() === 'apenas_numeros'
      ? 'apenas_numeros'
      : parametroTransformacao.trim() === 'para_decimal'
      ? 'para_decimal'
      : 'formatar_data';

  const erroTransformacaoAtual =
    tipoConversao === 'TRANSFORMACAO'
      ? parametroTransformacao.trim()
        ? validarParametroTransformacao(parametroTransformacao)
        : 'Informe a função de transformação.'
      : null;

  const erroExpressaoAtual =
    tipoConversao === 'EXPRESSAO' &&
    parametroExpressao.trim() !== '' &&
    !sintaxeJsonataValida(parametroExpressao)
      ? 'Sintaxe JSONata inválida na expressão de conversão.'
      : null;

  const condicaoTrimada = condicaoObrigatoriedade.trim();
  const erroCondicaoAtual =
    condicaoTrimada !== '' && !sintaxeJsonataValida(condicaoTrimada)
      ? 'Sintaxe JSONata inválida na condição de obrigatoriedade.'
      : null;
  const permiteInversa =
    (tipoConversao === 'DIRETA' || tipoConversao === 'DOMINIO') &&
    condicaoTrimada === '';
  const avisosR4 = sentido === 'LEGADO_PARA_FHIR'
    ? diagnosticarAderenciaRegraFhirR4({
        recurso,
        caminhoDestino,
        tipoConversao,
        parametroConversao: valorConstante,
        codigosDominio: linhas.map(({ codigoFhir }) => codigoFhir.trim()).filter(Boolean),
      })
    : [];

  return (
    <aside
      aria-label="Regras de transformação"
      className="fixed inset-y-0 right-0 z-40 flex w-full max-w-lg flex-col border-l border-slate-200 bg-white shadow-[-8px_0_24px_#0f172a12]"
    >
      <div className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-200 p-4 sm:px-5">
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-slate-900">Regras de transformação</h2>
          <p className="mt-2 flex flex-wrap items-baseline gap-1.5 text-sm">
            <code>
            {tipoConversao === 'CONSTANTE'
              ? `"${valorConstante || '...'}"`
              : caminhoOrigem || '(sem origem)'}
            </code>
            <span className="text-slate-400">→</span>
            <code className="font-semibold">{caminhoDestino || '(sem destino)'}</code>
          </p>
        </div>
        <button type="button" onClick={onCancelar} className="mapping-button mapping-button-ghost shrink-0">
          <span aria-hidden="true" className="text-lg leading-none">×</span> Fechar
        </button>
      </div>

      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4 pb-6 text-sm sm:px-5">
        {!somenteConstante && <fieldset className="space-y-2">
          <legend className="mb-2 text-base font-semibold text-slate-900">Como preencher o destino</legend>

          <label className="mapping-rule-option">
            <input
              type="radio"
              name="tipoRegra"
              aria-label={ROTULOS_CONVERSAO.DIRETA}
              aria-describedby="regra-direta-ajuda"
              className="mt-1 size-4 shrink-0 accent-blue-700"
              checked={tipoConversao === 'DIRETA'}
              onChange={() => {
                setErroLocal(null);
                setTipoConversao('DIRETA');
              }}
            />
            <span>
              <span className="block font-semibold text-slate-900">{ROTULOS_CONVERSAO.DIRETA}</span>
              <span id="regra-direta-ajuda" className="mapping-help block">Copia o valor e preserva o tipo original.</span>
            </span>
          </label>

          <label className="mapping-rule-option">
            <input
              type="radio"
              name="tipoRegra"
              aria-label={ROTULOS_CONVERSAO.DOMINIO}
              aria-describedby="regra-dominio-ajuda"
              className="mt-1 size-4 shrink-0 accent-blue-700"
              checked={tipoConversao === 'DOMINIO'}
              onChange={() => {
                setErroLocal(null);
                setTipoConversao('DOMINIO');
              }}
            />
            <span>
              <span className="block font-semibold text-slate-900">{ROTULOS_CONVERSAO.DOMINIO}</span>
              <span id="regra-dominio-ajuda" className="mapping-help block">Converte códigos usando uma tabela de domínio.</span>
            </span>
          </label>

          <label className="mapping-rule-option">
            <input
              type="radio"
              name="tipoRegra"
              aria-label={ROTULOS_CONVERSAO.CONSTANTE}
              aria-describedby="regra-constante-ajuda"
              className="mt-1 size-4 shrink-0 accent-blue-700"
              checked={tipoConversao === 'CONSTANTE'}
              onChange={() => {
                setErroLocal(null);
                setTipoConversao('CONSTANTE');
                setAplicarInversa(false);
              }}
            />
            <span>
              <span className="block font-semibold text-slate-900">{ROTULOS_CONVERSAO.CONSTANTE}</span>
              <span id="regra-constante-ajuda" className="mapping-help block">Grava sempre o mesmo texto no destino.</span>
            </span>
          </label>

          <label className="mapping-rule-option">
            <input
              type="radio"
              name="tipoRegra"
              aria-label={ROTULOS_CONVERSAO.TRANSFORMACAO}
              aria-describedby="regra-transformacao-ajuda"
              className="mt-1 size-4 shrink-0 accent-blue-700"
              checked={tipoConversao === 'TRANSFORMACAO'}
              onChange={() => {
                setErroLocal(null);
                setTipoConversao('TRANSFORMACAO');
                setAplicarInversa(false);
              }}
            />
            <span className="min-w-0 flex-1">
              <span className="block font-semibold text-slate-900">{ROTULOS_CONVERSAO.TRANSFORMACAO} <code>TRANSFORMACAO</code></span>
              <span id="regra-transformacao-ajuda" className="mapping-help block">Converte decimais, extrai dígitos ou formata datas pelo catálogo.</span>
            </span>
          </label>

          <label className="mapping-rule-option">
            <input
              type="radio"
              name="tipoRegra"
              aria-label={ROTULOS_CONVERSAO.EXPRESSAO}
              aria-describedby="regra-expressao-ajuda"
              className="mt-1 size-4 shrink-0 accent-blue-700"
              checked={tipoConversao === 'EXPRESSAO'}
              onChange={() => {
                setErroLocal(null);
                setTipoConversao('EXPRESSAO');
                setAplicarInversa(false);
              }}
            />
            <span className="min-w-0 flex-1">
              <span className="block font-semibold text-slate-900">{ROTULOS_CONVERSAO.EXPRESSAO} <code>EXPRESSAO</code></span>
              <span id="regra-expressao-ajuda" className="mapping-help block">Combina campos, filtra listas ou calcula valores com JSONata.</span>
            </span>
          </label>
        </fieldset>}

        <section aria-labelledby="regra-caminhos" className="space-y-5">
          <h3 id="regra-caminhos" className="text-base font-semibold text-slate-900">Caminhos e obrigatoriedade</h3>
          {tipoConversao !== 'CONSTANTE' && (
            <div>
              <label htmlFor="regra-origem" className="mb-1.5 block font-semibold text-slate-900">
                Caminho de origem <code>caminhoOrigem</code>
              </label>
              <input
                type="text"
                id="regra-origem"
                aria-label="Caminho de origem"
                aria-describedby="regra-origem-ajuda"
                value={caminhoOrigem}
                onChange={(e) => {
                  setErroLocal(null);
                  setCaminhoOrigem(e.target.value);
                  if (e.target.value.trim() === '$') {
                    setAplicarInversa(false);
                  }
                }}
                placeholder={exemploOrigemPlaceholder}
                className="mapping-control w-full font-mono text-[13.5px]"
              />
              <p id="regra-origem-ajuda" className="mapping-help mt-1.5">
                {tipoConversao === 'EXPRESSAO' ? (
                  <>
                    Use JSONPath simples começando com <code>$</code>, ou apenas <code>$</code> para ler a entrada inteira na fórmula.
                  </>
                ) : (
                  <>
                    Use JSONPath simples, começando com <code>$</code>, como <code>{exemploOrigemPlaceholder}</code>. Os índices começam em zero.
                  </>
                )}
              </p>
            </div>
          )}

          <div>
            <label htmlFor="regra-destino" className="mb-1.5 block font-semibold text-slate-900">
              Caminho de destino <code>caminhoDestino</code>
            </label>
            <input
              type="text"
              id="regra-destino"
              aria-label="Caminho de destino"
              aria-describedby="regra-destino-ajuda"
              readOnly={somenteConstante}
              value={caminhoDestino}
              onChange={(e) => {
                setErroLocal(null);
                setCaminhoDestino(e.target.value);
              }}
              placeholder={exemploDestinoPlaceholder}
              className="mapping-control w-full font-mono text-[13.5px] read-only:bg-slate-50"
            />
            <p id="regra-destino-ajuda" className="mapping-help mt-1.5">
              Use Dot Notation sem <code>$</code>, como <code>{exemploDestinoPlaceholder}</code>. Preencha índices consecutivos.
            </p>
          </div>

          <label className="flex items-start gap-2 font-semibold text-slate-900">
            <input
              type="checkbox"
              className="mt-0.5 size-4 shrink-0 accent-blue-700"
              aria-label="Campo obrigatório na conversão"
              checked={obrigatorio}
              onChange={(e) => setObrigatorio(e.target.checked)}
            />
            <span>Campo obrigatório na conversão <code>obrigatorio</code></span>
          </label>

          <div className="space-y-1.5">
            <label htmlFor="regra-condicao-obrigatoriedade" className="block font-semibold text-slate-900">
              Condição de obrigatoriedade <code>condicaoObrigatoriedade</code> (opcional)
            </label>
            <input
              type="text"
              id="regra-condicao-obrigatoriedade"
              aria-label="Condição de obrigatoriedade"
              aria-describedby="regra-condicao-ajuda"
              value={condicaoObrigatoriedade}
              onChange={(e) => {
                setErroLocal(null);
                const novoValor = e.target.value;
                setCondicaoObrigatoriedade(novoValor);
                if (novoValor.trim() !== '') {
                  setAplicarInversa(false);
                }
              }}
              placeholder="status = 'final'"
              className="mapping-control w-full font-mono text-[13.5px]"
            />
            <p id="regra-condicao-ajuda" className="mapping-help">
              Fórmula JSONata opcional sobre <code>$raiz</code> (ou campos da raiz). Se ficar em branco, a condição é removida.
            </p>
            {erroCondicaoAtual && (
              <p className="text-[13px] text-red-700">{erroCondicaoAtual}</p>
            )}
            {condicaoTrimada !== '' && !obrigatorio && sentido === 'FHIR_PARA_LEGADO' && (
              <p role="note" className="rounded-md border border-amber-200 bg-amber-50 p-2 text-[13px] text-amber-900">
                O motor ignora a condição de obrigatoriedade quando a regra é opcional no sentido FHIR → Legado.
              </p>
            )}
          </div>
        </section>

        {tipoConversao === 'TRANSFORMACAO' && (
          <section aria-labelledby="regra-transformacao" className="space-y-3">
            <h3 id="regra-transformacao" className="text-base font-semibold text-slate-900">
              Transformação do catálogo
            </h3>
            <div>
              <label htmlFor="regra-transformacao-funcao" className="mb-1.5 block font-semibold text-slate-900">
                Função do catálogo
              </label>
              <select
                id="regra-transformacao-funcao"
                aria-label="Função do catálogo"
                value={modoTransformacao}
                onChange={(e) => {
                  setErroLocal(null);
                  const escolha = e.target.value;
                  if (escolha === 'apenas_numeros' || escolha === 'para_decimal') {
                    setParametroTransformacao(escolha);
                  } else if (!parametroTransformacao.trim().startsWith('formatar_data(')) {
                    setParametroTransformacao('formatar_data(dd/MM/uuuu, uuuu-MM-dd)');
                  }
                }}
                className="mapping-control w-full"
              >
                <option value="apenas_numeros">apenas_numeros — Extrair apenas dígitos</option>
                <option value="para_decimal">para_decimal — Converter texto para decimal</option>
                <option value="formatar_data">formatar_data(...) — Converter datas, horas e fusos</option>
              </select>
            </div>
            <div>
              <label htmlFor="regra-transformacao-parametro" className="mb-1.5 block font-semibold text-slate-900">
                Parâmetro da transformação <code>parametroConversao</code>
              </label>
              <input
                type="text"
                id="regra-transformacao-parametro"
                aria-label="Parâmetro da transformação"
                aria-describedby="regra-transformacao-exemplos"
                value={parametroTransformacao}
                onChange={(e) => {
                  setErroLocal(null);
                  setParametroTransformacao(e.target.value);
                }}
                placeholder="formatar_data(dd/MM/uuuu, uuuu-MM-dd)"
                className="mapping-control w-full font-mono text-[13.5px]"
              />
              <p id="regra-transformacao-exemplos" className="mapping-help mt-1.5">
                Exemplos: <code>para_decimal</code>,{' '}
                <code>formatar_data(dd/MM/uuuu, uuuu-MM-dd)</code>,{' '}
                <code>formatar_data(uuuuMMdd HHmmss, FHIR_DATE_TIME, zonaOrigem=America/Fortaleza, zonaDestino=UTC)</code>.
              </p>
              {erroTransformacaoAtual && (
                <p className="mt-1 text-[13px] text-red-700">{erroTransformacaoAtual}</p>
              )}
            </div>
          </section>
        )}

        {tipoConversao === 'EXPRESSAO' && (
          <section aria-labelledby="regra-expressao" className="space-y-2">
            <h3 id="regra-expressao" className="text-base font-semibold text-slate-900">
              Fórmula JSONata
            </h3>
            <label htmlFor="regra-expressao-parametro" className="block font-semibold text-slate-900">
              Expressão JSONata <code>parametroConversao</code>
            </label>
            <textarea
              id="regra-expressao-parametro"
              aria-label="Expressão JSONata"
              aria-describedby="regra-expressao-parametro-ajuda"
              rows={4}
              value={parametroExpressao}
              onChange={(e) => {
                setErroLocal(null);
                setParametroExpressao(e.target.value);
              }}
              placeholder="$exists($valor) ? $string($valor) : $raiz.alternativo"
              className="mapping-control w-full py-2 font-mono text-[13.5px]"
            />
            <p id="regra-expressao-parametro-ajuda" className="mapping-help">
              Use <code>$valor</code> para o dado lido em <code>caminhoOrigem</code> e <code>$raiz</code> para o JSON de entrada completo. Para ler a raiz inteira, informe <code>$</code> em <code>caminhoOrigem</code>.
            </p>
            {erroExpressaoAtual && (
              <p className="text-[13px] text-red-700">{erroExpressaoAtual}</p>
            )}
          </section>
        )}

        {tipoConversao === 'CONSTANTE' && (
          <div className="space-y-2">
            <label htmlFor="regra-valor-constante" className="block font-semibold text-slate-900">
              Valor constante <code>parametroConversao</code>
            </label>
            <input
              type="text"
              id="regra-valor-constante"
              aria-label="Valor constante"
              aria-describedby="regra-constante-valor-ajuda"
              autoFocus={somenteConstante}
              value={valorConstante}
              onChange={(e) => {
                setErroLocal(null);
                setValorConstante(e.target.value);
              }}
              placeholder="CLINICA_DEMO ou 001"
              className="mapping-control w-full font-mono text-[13.5px]"
            />
            <p id="regra-constante-valor-ajuda" className="mapping-help">
              O valor é gravado como texto. Por exemplo, <code>"001"</code> mantém os zeros à esquerda.
            </p>
          </div>
        )}

        {tipoConversao === 'DOMINIO' && (
          <section aria-labelledby="regra-tabela" className="space-y-4">
            <h3 id="regra-tabela" className="text-base font-semibold text-slate-900">Tabela de domínio</h3>
            {configRascunho.dominios.length > 0 && (
              <div>
                <label htmlFor="regra-dominio" className="mb-1.5 block font-semibold text-slate-900">
                  Selecionar domínio existente no rascunho
                </label>
                <select
                  id="regra-dominio"
                  aria-label="Selecionar domínio existente"
                  value={
                    dominioOriginalNome &&
                    configRascunho.dominios.some((d) => d.nome === dominioOriginalNome)
                      ? dominioOriginalNome
                      : '__NOVO__'
                  }
                  onChange={(e) => carregarDominioExistente(e.target.value)}
                  className="mapping-control w-full"
                >
                  <option value="__NOVO__">+ Criar nova tabela de domínio</option>
                  {configRascunho.dominios.map((dom) => {
                    const amostra = Object.entries(dom.equivalencia)
                      .slice(0, 2)
                      .map(([k, v]) => `${k}→${v}`)
                      .join(', ');
                    return (
                      <option key={dom.nome} value={dom.nome}>
                        {dom.nome} {amostra ? `(${amostra})` : ''}
                      </option>
                    );
                  })}
                </select>
              </div>
            )}

            <div>
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                <label htmlFor="regra-nome-tabela" className="block font-semibold text-slate-900">
                  Nome da tabela
                </label>
                {dominioOriginalNome && onExcluirDominio && (
                  <button
                    type="button"
                    onClick={handleExcluirDominio}
                    className="text-[13px] font-semibold text-red-700 hover:underline"
                  >
                    Excluir domínio
                  </button>
                )}
              </div>
              <input
                type="text"
                id="regra-nome-tabela"
                aria-label="Nome da tabela"
                value={nomeTabela}
                onChange={(e) => setNomeTabela(e.target.value)}
                className="mapping-control w-full font-mono text-[13.5px]"
              />
              {dominioOriginalNome && (
                <p className="mapping-help mt-1.5">
                  Referenciada por <strong>{referenciasDominio.length}</strong> regra(s) no rascunho.
                  {nomeTabela.trim() !== dominioOriginalNome &&
                    ' Ao aplicar, todas as referências nos dois sentidos serão atualizadas.'}
                </p>
              )}
            </div>

            <div className="space-y-2">
              <div className="grid grid-cols-3 gap-2 text-[13px] font-semibold text-slate-900">
                <span>Valor origem</span>
                <span>Código destino</span>
                <span>Rótulo (UI)</span>
              </div>
              {linhas.map((linha, idx) => (
                <div key={linha.id} className="grid grid-cols-3 gap-2">
                  <input
                    aria-label={`Valor origem linha ${idx + 1}`}
                    value={linha.valorLegado}
                    onChange={(e) => {
                      setErroLocal(null);
                      setLinhas((prev) =>
                        prev.map((l) =>
                          l.id === linha.id ? { ...l, valorLegado: e.target.value } : l
                        )
                      );
                    }}
                    placeholder="EXAME-001"
                    className="mapping-control w-full font-mono text-[13.5px]"
                  />
                  <input
                    aria-label={`Código destino linha ${idx + 1}`}
                    value={linha.codigoFhir}
                    onChange={(e) => {
                      setErroLocal(null);
                      setLinhas((prev) =>
                        prev.map((l) =>
                          l.id === linha.id ? { ...l, codigoFhir: e.target.value } : l
                        )
                      );
                    }}
                    placeholder="LAB-042"
                    className="mapping-control w-full font-mono text-[13.5px]"
                  />
                  <input
                    aria-label={`Rótulo linha ${idx + 1}`}
                    value={linha.rotulo}
                    onChange={(e) =>
                      setLinhas((prev) =>
                        prev.map((l) =>
                          l.id === linha.id ? { ...l, rotulo: e.target.value } : l
                        )
                      )
                    }
                    placeholder="Opcional"
                    className="mapping-control w-full"
                  />
                </div>
              ))}
              <button
                type="button"
                onClick={() =>
                  setLinhas((prev) => [
                    ...prev,
                    { id: crypto.randomUUID(), valorLegado: '', codigoFhir: '', rotulo: '' },
                  ])
                }
                className="mapping-button mapping-button-ghost text-blue-700"
              >
                + Adicionar linha
              </button>
            </div>
          </section>
        )}

        <div className="space-y-1.5">
          <label htmlFor="regra-origem-ausente" className="block font-semibold text-slate-900">
            Se o valor de origem não for encontrado
          </label>
          <select
            id="regra-origem-ausente"
            disabled
            value="REJEITAR"
            className="mapping-control w-full bg-slate-100 text-slate-600"
          >
            <option value="REJEITAR">Rejeitar com OperationOutcome</option>
          </select>
        </div>

        {permiteInversa && (
          <label className="flex items-start gap-2 text-slate-900">
            <input
              type="checkbox"
              disabled={caminhoOrigem.trim() === '$'}
              checked={caminhoOrigem.trim() !== '$' && aplicarInversa}
              onChange={(e) => setAplicarInversa(e.target.checked)}
              className="mt-0.5 size-4 shrink-0 accent-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
            />
            <span>
              <span className="block font-semibold">Aplicar inversa automaticamente</span>
              <span className="mapping-help block">
                {caminhoOrigem.trim() === '$'
                  ? 'Indisponível quando a origem é o documento inteiro ($).'
                  : 'Cria a regra no outro sentido quando a inversão é possível.'}
              </span>
            </span>
          </label>
        )}

        {mensagemInfo && (
          <p role="status" className="rounded-md border border-emerald-200 bg-emerald-50 p-2 text-[13px] text-emerald-800">
            {mensagemInfo}
          </p>
        )}

        {erroLocal && (
          <p
            role="alert"
            className="rounded-md border border-red-200 bg-red-50 p-2 text-[13px] text-red-800"
          >
            {erroLocal}
          </p>
        )}
      </div>

      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-white p-3 sm:px-5 sm:py-4">
        {avisosR4.length > 0 && (
          <div
            role="note"
            className="max-h-32 basis-full overflow-auto wrap-break-word rounded-md border border-amber-200 bg-amber-50 p-2 text-[13px] text-amber-900"
          >
            {avisosR4.map((aviso) => <p key={aviso}>{aviso}</p>)}
          </div>
        )}
        {onRemover && <button
          type="button"
          onClick={onRemover}
          className="mapping-button mapping-button-ghost text-red-700 hover:bg-red-50"
        >
          Remover conexão
        </button>}
        <div className="ml-auto flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onCancelar}
            className="mapping-button"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleAplicar}
            className="mapping-button mapping-button-primary"
          >
            Aplicar regra
          </button>
        </div>
      </div>
    </aside>
  );
};
