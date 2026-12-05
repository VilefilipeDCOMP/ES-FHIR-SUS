import {
  FHIR_CATALOG,
  normalizarIndicesCaminhoFhir,
  obterBindingObrigatorioFhir,
  obterTipoNaoTextualDestinoFhir,
  VARIANTES_VALUE_X_OBSERVATION,
  type CatalogoFhir,
  type RequisitoObrigatorioFhir,
} from '../data/fhirCatalog';
import type {
  DominioValores,
  MapeamentoConfig,
  RecursoFhir,
  RegraCampo,
  SentidoTipo,
  TipoConversao,
  TipoConversaoAvancada,
} from '../types/domain';
import type {
  AlvoNavegacaoErro,
  ErroValidacao,
  LinhaTerminologiaUI,
} from '../types/ui';
import { sintaxeJsonataValida, validarParametroTransformacao } from './validarMapeamentoPorSentido';

export interface SegmentoCaminho {
  campo: string | null;
  indice: number | null;
}

const SEGMENTO_REGEX = /\.([A-Za-z_][A-Za-z0-9_-]*)|\[(0|[1-9][0-9]*)\]/g;

export function analisarCaminhoOrigem(caminho: string): {
  ok: boolean;
  segmentos: SegmentoCaminho[];
  erro?: string;
} {
  if (!caminho || !caminho.startsWith('$')) {
    return {
      ok: false,
      segmentos: [],
      erro: 'Sintaxe de caminho não suportada. O caminho de origem deve iniciar com "$" (ex.: $.codigoExame ou $.identifier[0].value).',
    };
  }
  if (caminho.includes('..') || caminho.includes('*') || caminho.includes('[?')) {
    return {
      ok: false,
      segmentos: [],
      erro: 'Sintaxe de caminho não suportada: filtros, curingas e busca recursiva não fazem parte do subconjunto do motor.',
    };
  }
  if (/\[0[0-9]+\]/.test(caminho) || /\[-[0-9]+\]/.test(caminho)) {
    return {
      ok: false,
      segmentos: [],
      erro: 'Sintaxe de caminho não suportada: os índices de array devem ser inteiros não negativos iniciando em 0 (sem zeros à esquerda).',
    };
  }
  return analisarSufixoCaminho(caminho.slice(1));
}

export function analisarCaminhoDestino(caminho: string): {
  ok: boolean;
  segmentos: SegmentoCaminho[];
  erro?: string;
} {
  if (!caminho || !caminho.trim()) {
    return {
      ok: false,
      segmentos: [],
      erro: 'O caminho de destino é obrigatório.',
    };
  }
  if (caminho.startsWith('$') || caminho.startsWith('.') || caminho.startsWith('[')) {
    return {
      ok: false,
      segmentos: [],
      erro: 'Sintaxe de caminho não suportada. No destino, use Dot Notation iniciando por uma propriedade (ex.: numeroPedido ou code.coding[0].code).',
    };
  }
  if (/\[0[0-9]+\]/.test(caminho) || /\[-[0-9]+\]/.test(caminho)) {
    return {
      ok: false,
      segmentos: [],
      erro: 'Sintaxe de caminho não suportada: os índices de array começam em zero.',
    };
  }
  const res = analisarSufixoCaminho(`.${caminho}`);
  if (!res.ok || res.segmentos.length === 0 || res.segmentos[0]?.indice !== null) {
    return {
      ok: false,
      segmentos: [],
      erro: res.erro ?? 'Sintaxe de caminho não suportada.',
    };
  }
  return res;
}

function analisarSufixoCaminho(sufixo: string): {
  ok: boolean;
  segmentos: SegmentoCaminho[];
  erro?: string;
} {
  const segmentos: SegmentoCaminho[] = [];
  const regex = new RegExp(SEGMENTO_REGEX.source, 'g');
  let posicao = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(sufixo)) !== null) {
    if (match.index !== posicao) {
      return {
        ok: false,
        segmentos: [],
        erro: 'Sintaxe de caminho não suportada.',
      };
    }
    if (match[1] !== undefined) {
      segmentos.push({ campo: match[1], indice: null });
    } else if (match[2] !== undefined) {
      const idx = Number.parseInt(match[2], 10);
      if (!Number.isSafeInteger(idx) || idx < 0) {
        return {
          ok: false,
          segmentos: [],
          erro: 'Sintaxe de caminho não suportada.',
        };
      }
      segmentos.push({ campo: null, indice: idx });
    }
    posicao = regex.lastIndex;
  }

  if (posicao !== sufixo.length) {
    return {
      ok: false,
      segmentos: [],
      erro: 'Sintaxe de caminho não suportada.',
    };
  }

  return { ok: true, segmentos };
}

interface NoSaidaValidacao {
  filhos: Map<string, { seg: SegmentoCaminho; no: NoSaidaValidacao }>;
  terminal: boolean;
}

function chaveSegmento(seg: SegmentoCaminho): string {
  return seg.indice !== null ? `[${seg.indice}]` : `.${seg.campo}`;
}

/**
 * replica exatamente a validação de conflitos e lacunas de SaidaJson.java e ValidacaoCaminhos.errosDestino:
 * - destinos duplicados no mesmo recurso e sentido
 * - conflito entre folha escalar e objeto/array intermediário (ex.: "dados" e "dados.codigo")
 * - conflito entre objeto e array no mesmo nó (ex.: "dados.codigo" e "dados[0]")
 * - lacunas em índices de array de destino (ex.: "identifier[1].value" sem o índice 0)
 */
export function validarDestinosDoSentido(destinos: string[]): Map<number, string> {
  const erros = new Map<number, string>();
  const raiz: NoSaidaValidacao = { filhos: new Map(), terminal: false };

  for (let i = 0; i < destinos.length; i++) {
    const dest = destinos[i];
    if (!dest || !dest.trim()) continue;

    const analise = analisarCaminhoDestino(dest);
    if (!analise.ok) {
      erros.set(i, analise.erro ?? 'Sintaxe de caminho não suportada.');
      continue;
    }

    let atual = raiz;
    let conflitoDetectado = false;

    for (const seg of analise.segmentos) {
      const primeiroFilho = atual.filhos.values().next().value as
        | { seg: SegmentoCaminho; no: NoSaidaValidacao }
        | undefined;
      const temFilhosDeOutroTipo =
        primeiroFilho !== undefined &&
        (primeiroFilho.seg.indice !== null) !== (seg.indice !== null);

      if (atual.terminal || temFilhosDeOutroTipo) {
        erros.set(i, 'O destino é duplicado ou incompatível com outra regra.');
        conflitoDetectado = true;
        break;
      }

      const chave = chaveSegmento(seg);
      let entrada = atual.filhos.get(chave);
      if (!entrada) {
        entrada = { seg, no: { filhos: new Map(), terminal: false } };
        atual.filhos.set(chave, entrada);
      }
      atual = entrada.no;
    }

    if (conflitoDetectado) continue;

    if (atual.terminal || atual.filhos.size > 0) {
      erros.set(i, 'O destino é duplicado ou incompatível com outra regra.');
      continue;
    }

    // uma regra opcional ainda reserva o destino para detectar colisões
    atual.terminal = true;
  }

  if (erros.size === 0) {
    const erroLacuna = verificarLacunasArray(raiz, '');
    if (erroLacuna) {
      erros.set(-1, erroLacuna);
    }
  }

  return erros;
}

function verificarLacunasArray(no: NoSaidaValidacao, caminhoAtual: string): string | null {
  if (no.terminal || no.filhos.size === 0) return null;

  const entradas = [...no.filhos.values()];
  const ehArray = entradas[0]?.seg.indice !== null;

  if (ehArray) {
    entradas.sort((a, b) => (a.seg.indice ?? 0) - (b.seg.indice ?? 0));
    let tamanhoEsperado = 0;
    for (const entrada of entradas) {
      const idx = entrada.seg.indice ?? 0;
      const destino = `${caminhoAtual}[${idx}]`;
      if (idx !== tamanhoEsperado) {
        return `O índice deixaria uma lacuna no array de destino. (${destino})`;
      }
      tamanhoEsperado++;
      const erroFilho = verificarLacunasArray(entrada.no, destino);
      if (erroFilho) return erroFilho;
    }
    return null;
  }

  for (const entrada of entradas) {
    const campo = entrada.seg.campo ?? '';
    const destino = caminhoAtual ? `${caminhoAtual}.${campo}` : campo;
    const erroFilho = verificarLacunasArray(entrada.no, destino);
    if (erroFilho) return erroFilho;
  }

  return null;
}

/** Envia apenas os campos da regra previstos no contrato. */
export function serializarRegraParaContrato(regra: RegraCampo): RegraCampo {
  const caminhoDestino = regra.caminhoDestino.trim();
  const condicao = typeof regra.condicaoObrigatoriedade === 'string'
    ? regra.condicaoObrigatoriedade.trim()
    : '';
  const obrigatoriedade = {
    obrigatorio: regra.obrigatorio === true,
    ...(condicao ? { condicaoObrigatoriedade: condicao } : {}),
  };
  if (regra.tipoConversao === 'CONSTANTE') {
    return {
      caminhoDestino,
      tipoConversao: 'CONSTANTE',
      parametroConversao: String(regra.parametroConversao),
      ...obrigatoriedade,
    };
  }
  if (regra.tipoConversao === 'DIRETA') {
    return {
      caminhoOrigem: regra.caminhoOrigem.trim(),
      caminhoDestino,
      tipoConversao: 'DIRETA',
      parametroConversao: null,
      ...obrigatoriedade,
    };
  }
  return {
    caminhoOrigem: regra.caminhoOrigem.trim(),
    caminhoDestino,
    tipoConversao: regra.tipoConversao,
    parametroConversao: (regra.parametroConversao ?? '').trim(),
    ...obrigatoriedade,
  };
}

export function serializarConfigParaContrato(config: MapeamentoConfig): MapeamentoConfig {
  return {
    mapeamentos: config.mapeamentos.map((m) => ({
      recurso: m.recurso,
      toLegado: m.toLegado.map(serializarRegraParaContrato),
      toFHIR: m.toFHIR.map(serializarRegraParaContrato),
    })),
    dominios: config.dominios.map((d) => ({
      nome: d.nome.trim(),
      equivalencia: { ...d.equivalencia },
    })),
  };
}

export interface ReferenciaDominio {
  recurso: RecursoFhir;
  sentido: SentidoTipo;
  lista: 'toLegado' | 'toFHIR';
  indiceRegra: number;
  caminhoDestino: string;
  local: string;
}

export function listarReferenciasDominio(
  config: MapeamentoConfig,
  nomeDominio: string
): ReferenciaDominio[] {
  const refs: ReferenciaDominio[] = [];
  config.mapeamentos.forEach((map, idxMap) => {
    map.toLegado.forEach((regra, idxRegra) => {
      if (regra.tipoConversao === 'DOMINIO' && regra.parametroConversao === nomeDominio) {
        refs.push({
          recurso: map.recurso,
          sentido: 'FHIR_PARA_LEGADO',
          lista: 'toLegado',
          indiceRegra: idxRegra,
          caminhoDestino: regra.caminhoDestino,
          local: `mapeamentos[${idxMap}].toLegado[${idxRegra}].parametroConversao`,
        });
      }
    });
    map.toFHIR.forEach((regra, idxRegra) => {
      if (regra.tipoConversao === 'DOMINIO' && regra.parametroConversao === nomeDominio) {
        refs.push({
          recurso: map.recurso,
          sentido: 'LEGADO_PARA_FHIR',
          lista: 'toFHIR',
          indiceRegra: idxRegra,
          caminhoDestino: regra.caminhoDestino,
          local: `mapeamentos[${idxMap}].toFHIR[${idxRegra}].parametroConversao`,
        });
      }
    });
  });
  return refs;
}

export function renomearDominioNaConfig(
  config: MapeamentoConfig,
  nomeAntigo: string,
  nomeNovo: string
): { configAtualizada: MapeamentoConfig; regrasAtualizadas: number; erro?: string } {
  const next = structuredClone(config);
  const novoTrim = nomeNovo.trim();
  if (!novoTrim) {
    return {
      configAtualizada: next,
      regrasAtualizadas: 0,
      erro: 'O nome do domínio não pode ser vazio.',
    };
  }
  if (novoTrim !== nomeAntigo && next.dominios.some((d) => d.nome === novoTrim)) {
    return {
      configAtualizada: next,
      regrasAtualizadas: 0,
      erro: `Já existe um domínio com o nome "${novoTrim}".`,
    };
  }
  let regrasAtualizadas = 0;

  for (const dom of next.dominios) {
    if (dom.nome === nomeAntigo) {
      dom.nome = novoTrim;
    }
  }

  for (const map of next.mapeamentos) {
    for (const r of map.toLegado) {
      if (r.tipoConversao === 'DOMINIO' && r.parametroConversao === nomeAntigo) {
        r.parametroConversao = novoTrim;
        regrasAtualizadas++;
      }
    }
    for (const r of map.toFHIR) {
      if (r.tipoConversao === 'DOMINIO' && r.parametroConversao === nomeAntigo) {
        r.parametroConversao = novoTrim;
        regrasAtualizadas++;
      }
    }
  }

  return { configAtualizada: next, regrasAtualizadas };
}

export function interpretarLocalErro(
  local: string,
  config: MapeamentoConfig,
  contextoTeste?: { recurso: RecursoFhir; sentido: SentidoTipo }
): AlvoNavegacaoErro | undefined {
  const matchRegra = /^mapeamentos\[(\d+)\]\.(toLegado|toFHIR)(?:\[(\d+)\])?/.exec(local);
  if (matchRegra) {
    const idxMap = Number.parseInt(matchRegra[1]!, 10);
    const lista = matchRegra[2] as 'toLegado' | 'toFHIR';
    const idxRegra = matchRegra[3] !== undefined ? Number.parseInt(matchRegra[3], 10) : undefined;
    const map = config.mapeamentos[idxMap];
    if (!map) return undefined;
    const sentido: SentidoTipo = lista === 'toLegado' ? 'FHIR_PARA_LEGADO' : 'LEGADO_PARA_FHIR';
    const regras = lista === 'toLegado' ? map.toLegado : map.toFHIR;
    const regra = idxRegra !== undefined ? regras[idxRegra] : undefined;
    return {
      recurso: map.recurso,
      sentido,
      indiceRegra: idxRegra,
      caminhoDestino: regra?.caminhoDestino,
      nomeDominio:
        regra?.tipoConversao === 'DOMINIO' ? regra.parametroConversao : undefined,
    };
  }

  const matchMap = /^mapeamentos\[(\d+)\]/.exec(local);
  if (matchMap) {
    const idxMap = Number.parseInt(matchMap[1]!, 10);
    const map = config.mapeamentos[idxMap];
    if (map) {
      const sentido: SentidoTipo =
        map.toFHIR.length > 0 || map.toLegado.length === 0
          ? 'LEGADO_PARA_FHIR'
          : 'FHIR_PARA_LEGADO';
      return { recurso: map.recurso, sentido };
    }
  }

  const matchDom = /^dominios\[(\d+)\]/.exec(local);
  if (matchDom) {
    const idxDom = Number.parseInt(matchDom[1]!, 10);
    const dom = config.dominios[idxDom];
    if (dom) {
      const refs = listarReferenciasDominio(config, dom.nome);
      const primeiraRef = refs[0];
      return {
        nomeDominio: dom.nome,
        recurso: primeiraRef?.recurso,
        sentido: primeiraRef?.sentido,
        indiceRegra: primeiraRef?.indiceRegra,
        caminhoDestino: primeiraRef?.caminhoDestino,
      };
    }
  }

  if (contextoTeste) {
    const regras = obterRegrasDoSentido(config, contextoTeste.recurso, contextoTeste.sentido);
    const idxRegra = regras.findIndex(
      (r) =>
        r.caminhoDestino === local ||
        (r.tipoConversao !== 'CONSTANTE' && r.caminhoOrigem === local)
    );
    if (idxRegra >= 0) {
      const regra = regras[idxRegra]!;
      return {
        recurso: contextoTeste.recurso,
        sentido: contextoTeste.sentido,
        indiceRegra: idxRegra,
        caminhoDestino: regra.caminhoDestino,
        nomeDominio: regra.tipoConversao === 'DOMINIO' ? regra.parametroConversao : undefined,
      };
    }
    if (local === 'MAPEAMENTO_INEXISTENTE') {
      return { recurso: contextoTeste.recurso, sentido: contextoTeste.sentido };
    }
  }

  return undefined;
}

/** Compara caminhos dentro de coleções independentemente da posição do item. */
export function caminhoFhirAtendeRequisito(
  caminho: string,
  requisito: { caminhosAceitos: readonly string[]; objetosAceitos?: readonly string[] }
): boolean {
  if (!analisarCaminhoDestino(caminho).ok) return false;
  const relativo = normalizarIndicesCaminhoFhir(caminho);
  return requisito.caminhosAceitos.includes(relativo) || requisito.objetosAceitos?.includes(relativo) === true;
}

export function diagnosticarAderenciaRegraFhirR4(params: {
  recurso: RecursoFhir;
  caminhoDestino: string;
  tipoConversao: TipoConversao | TipoConversaoAvancada;
  parametroConversao?: string | null;
  codigosDominio?: readonly string[];
  catalogo?: CatalogoFhir;
}): string[] {
  const dest = params.caminhoDestino.trim();
  if (!dest || !analisarCaminhoDestino(dest).ok) return [];

  const problemas: string[] = [];
  const catalogo = params.catalogo ?? FHIR_CATALOG;
  const valor = params.parametroConversao ?? '';

  if (dest === 'resourceType' && params.tipoConversao === 'CONSTANTE') {
    if (valor.trim() && valor !== params.recurso) {
      problemas.push(
        `O valor constante de resourceType deve ser "${params.recurso}" (recebido "${valor}").`
      );
    }
    return problemas;
  }

  const tipoNaoTextual = obterTipoNaoTextualDestinoFhir(params.recurso, dest, catalogo);
  if (params.tipoConversao === 'CONSTANTE' && tipoNaoTextual !== undefined) {
    if (tipoNaoTextual === 'objeto') {
      problemas.push(
        `O elemento "${dest}" é um objeto estruturado no FHIR R4 e não aceita CONSTANTE textual (mapeie seus subcampos ou use EXPRESSAO).`
      );
    } else {
      const sugestao =
        tipoNaoTextual === 'decimal'
          ? 'DIRETA, TRANSFORMACAO (para_decimal) ou EXPRESSAO JSONata'
          : 'DIRETA ou EXPRESSAO JSONata';
      problemas.push(
        `O campo "${dest}" exige tipo ${tipoNaoTextual} no FHIR R4, mas CONSTANTE grava texto literal (use ${sugestao}).`
      );
    }
  }

  const binding = obterBindingObrigatorioFhir(params.recurso, dest);
  if (binding) {
    const valoresAceitos = `Os códigos aceitos são ${binding.codigosAceitos.join(', ')}.`;
    if (params.tipoConversao === 'CONSTANTE' && valor.trim() && !binding.codigosAceitos.includes(valor)) {
      problemas.push(
        `Código ${JSON.stringify(valor)} inválido para "${dest}" no ValueSet R4 (${binding.nomeValueSet}). ${valoresAceitos}`
      );
    } else if (params.tipoConversao === 'DOMINIO' && params.codigosDominio) {
      const invalidos = new Set(params.codigosDominio.filter((codigo) => !binding.codigosAceitos.includes(codigo)));
      if (invalidos.size > 0) {
        const codigos = [...invalidos].map((codigo) => JSON.stringify(codigo)).join(', ');
        problemas.push(
          `A tabela de domínio usa ${codigos} em "${dest}", fora do ValueSet R4 (${binding.nomeValueSet}). ${valoresAceitos}`
        );
      }
    }
  }

  return problemas;
}

export interface ResumoObrigatorios {
  mapeados: number;
  total: number;
  pendentes: RequisitoObrigatorioFhir[];
  errosUx: ErroValidacao[];
  avisosUx: ErroValidacao[];
}

export function obterRegrasDoSentido(
  config: MapeamentoConfig,
  recurso: RecursoFhir,
  sentido: SentidoTipo
): RegraCampo[] {
  const map = config.mapeamentos.find((m) => m.recurso === recurso);
  if (!map) return [];
  return sentido === 'LEGADO_PARA_FHIR' ? map.toFHIR : map.toLegado;
}

export function avaliarPendenciasRecurso(
  config: MapeamentoConfig,
  recurso: RecursoFhir,
  sentido: SentidoTipo,
  catalogo: CatalogoFhir = FHIR_CATALOG
): ResumoObrigatorios {
  const {
    mapeados,
    total,
    pendentes,
    errosUx,
    avisosUx,
  } = avaliarPendenciasRecursoDetalhado(config, recurso, sentido, catalogo);
  return { mapeados, total, pendentes, errosUx, avisosUx };
}

function regraSemprePopulaDestino(regra: RegraCampo): boolean {
  if (regra.tipoConversao === 'CONSTANTE') {
    return true;
  }
  const temCondicao =
    typeof regra.condicaoObrigatoriedade === 'string' &&
    regra.condicaoObrigatoriedade.trim() !== '';
  return regra.obrigatorio === true && !temCondicao;
}

function avaliarPendenciasRecursoDetalhado(
  config: MapeamentoConfig,
  recurso: RecursoFhir,
  sentido: SentidoTipo,
  catalogo: CatalogoFhir = FHIR_CATALOG
): ResumoObrigatorios & { avisosBloqueantesUx: ErroValidacao[] } {
  const idxMap = config.mapeamentos.findIndex((m) => m.recurso === recurso);
  const listaNome = sentido === 'LEGADO_PARA_FHIR' ? 'toFHIR' : 'toLegado';
  const prefixoLocal = idxMap >= 0 ? `mapeamentos[${idxMap}].${listaNome}` : `${recurso}.${listaNome}`;
  const regras = obterRegrasDoSentido(config, recurso, sentido);
  const requisitos = sentido === 'LEGADO_PARA_FHIR' ? catalogo[recurso].requisitos : [];
  const errosUx: ErroValidacao[] = [];
  const avisosUx: ErroValidacao[] = [];
  const avisosBloqueantesUx: ErroValidacao[] = [];
  const regrasInvalidas = new Set<number>();
  const registrarAvisoBloqueante = (aviso: ErroValidacao): void => {
    avisosUx.push(aviso);
    avisosBloqueantesUx.push(aviso);
  };

  regras.forEach((regra, idx) => {
    const localRegra = `${prefixoLocal}[${idx}]`;

    if (regra.tipoConversao !== 'CONSTANTE') {
      const origRes = analisarCaminhoOrigem(regra.caminhoOrigem);
      if (!origRes.ok) {
        regrasInvalidas.add(idx);
        errosUx.push({
          local: `${localRegra}.caminhoOrigem`,
          motivo: origRes.erro ?? 'Sintaxe de caminho não suportada.',
          severidade: 'ERRO',
          campoDestino: regra.caminhoDestino,
          alvo: { recurso, sentido, indiceRegra: idx, caminhoDestino: regra.caminhoDestino },
        });
      }
    }

    let dominioDaRegra: DominioValores | undefined;

    if (regra.tipoConversao === 'DIRETA') {
      const paramDireta = (regra as { parametroConversao: unknown }).parametroConversao;
      if (paramDireta !== null && paramDireta !== undefined && String(paramDireta).trim() !== '') {
        regrasInvalidas.add(idx);
        errosUx.push({
          local: `${localRegra}.parametroConversao`,
          motivo: 'deve ficar vazio (null) em DIRETA.',
          severidade: 'ERRO',
          campoDestino: regra.caminhoDestino,
          alvo: { recurso, sentido, indiceRegra: idx, caminhoDestino: regra.caminhoDestino },
        });
      }
    } else if (regra.tipoConversao === 'DOMINIO') {
      const nomeDom = regra.parametroConversao.trim();
      const dom = config.dominios.find((d) => d.nome === nomeDom);
      dominioDaRegra = dom;
      if (!nomeDom) {
        regrasInvalidas.add(idx);
        errosUx.push({
          local: `${localRegra}.parametroConversao`,
          motivo: 'obrigatório em DOMINIO (nome do domínio).',
          severidade: 'ERRO',
          campoDestino: regra.caminhoDestino,
          alvo: { recurso, sentido, indiceRegra: idx, caminhoDestino: regra.caminhoDestino },
        });
      } else if (!dom || Object.keys(dom.equivalencia).length === 0) {
        regrasInvalidas.add(idx);
        errosUx.push({
          local: `${localRegra}.parametroConversao`,
          motivo: `domínio inexistente ou vazio: ${nomeDom}`,
          severidade: 'ERRO',
          campoDestino: regra.caminhoDestino,
          alvo: {
            recurso,
            sentido,
            indiceRegra: idx,
            caminhoDestino: regra.caminhoDestino,
            nomeDominio: nomeDom,
          },
        });
      }
    } else if (regra.tipoConversao === 'CONSTANTE') {
      if (!regra.parametroConversao || regra.parametroConversao.trim() === '') {
        regrasInvalidas.add(idx);
        errosUx.push({
          local: `${localRegra}.parametroConversao`,
          motivo: 'obrigatório em CONSTANTE.',
          severidade: 'ERRO',
          campoDestino: regra.caminhoDestino,
          alvo: { recurso, sentido, indiceRegra: idx, caminhoDestino: regra.caminhoDestino },
        });
      }
    } else if (regra.tipoConversao === 'TRANSFORMACAO') {
      const erroTransformacao = validarParametroTransformacao(regra.parametroConversao ?? '');
      if (erroTransformacao) {
        regrasInvalidas.add(idx);
        errosUx.push({
          local: `${localRegra}.parametroConversao`,
          motivo: erroTransformacao,
          severidade: 'ERRO',
          campoDestino: regra.caminhoDestino,
          alvo: { recurso, sentido, indiceRegra: idx, caminhoDestino: regra.caminhoDestino },
        });
      }
    } else if (regra.tipoConversao === 'EXPRESSAO') {
      const expressao = (regra.parametroConversao ?? '').trim();
      if (!expressao || !sintaxeJsonataValida(expressao)) {
        regrasInvalidas.add(idx);
        errosUx.push({
          local: `${localRegra}.parametroConversao`,
          motivo: 'Informe uma expressão JSONata válida.',
          severidade: 'ERRO',
          campoDestino: regra.caminhoDestino,
          alvo: { recurso, sentido, indiceRegra: idx, caminhoDestino: regra.caminhoDestino },
        });
      }
    }

    if (regra.condicaoObrigatoriedade != null) {
      const condicao = typeof regra.condicaoObrigatoriedade === 'string'
        ? regra.condicaoObrigatoriedade
        : '';
      if (!sintaxeJsonataValida(condicao)) {
        regrasInvalidas.add(idx);
        errosUx.push({
          local: `${localRegra}.condicaoObrigatoriedade`,
          motivo: 'Informe uma condição JSONata válida.',
          severidade: 'ERRO',
          campoDestino: regra.caminhoDestino,
          alvo: { recurso, sentido, indiceRegra: idx, caminhoDestino: regra.caminhoDestino },
        });
      }
    }

    if (sentido === 'LEGADO_PARA_FHIR' && !regrasInvalidas.has(idx)) {
      const problemasR4 = diagnosticarAderenciaRegraFhirR4({
        recurso,
        caminhoDestino: regra.caminhoDestino,
        tipoConversao: regra.tipoConversao,
        parametroConversao: regra.parametroConversao,
        codigosDominio: dominioDaRegra && Object.values(dominioDaRegra.equivalencia),
        catalogo,
      });
      if (problemasR4.length > 0) {
        regrasInvalidas.add(idx);
        for (const motivo of problemasR4) {
          registrarAvisoBloqueante({
            local: `${localRegra}.parametroConversao`,
            motivo,
            severidade: 'AVISO',
            campoDestino: regra.caminhoDestino,
            alvo: {
              recurso,
              sentido,
              indiceRegra: idx,
              caminhoDestino: regra.caminhoDestino,
              nomeDominio: dominioDaRegra?.nome,
            },
          });
        }
      }
    }
  });

  const errosDestinos = validarDestinosDoSentido(regras.map((r) => r.caminhoDestino));
  for (const [idx, msg] of errosDestinos.entries()) {
    if (idx >= 0) regrasInvalidas.add(idx);
    const localErro = idx < 0 ? prefixoLocal : `${prefixoLocal}[${idx}].caminhoDestino`;
    const regra = idx >= 0 ? regras[idx] : undefined;
    errosUx.push({
      local: localErro,
      motivo: msg,
      severidade: 'ERRO',
      campoDestino: regra?.caminhoDestino,
      alvo: {
        recurso,
        sentido,
        indiceRegra: idx >= 0 ? idx : undefined,
        caminhoDestino: regra?.caminhoDestino,
      },
    });
  }

  if (sentido === 'LEGADO_PARA_FHIR' && recurso === 'Observation') {
    const variantes = regras.map(({ caminhoDestino }) => caminhoDestino.trim().split(/[.[]/, 1)[0] ?? '');
    const variantesUsadas = new Set(variantes.filter((variante) => VARIANTES_VALUE_X_OBSERVATION.has(variante)));
    const variantesSemprePopuladas = new Set(
      variantes.filter((variante, idx) => {
        const regra = regras[idx];
        return Boolean(
          regra &&
          VARIANTES_VALUE_X_OBSERVATION.has(variante) &&
          regraSemprePopulaDestino(regra)
        );
      })
    );

    if (variantesSemprePopuladas.size > 1) {
      const primeiraVariante = variantesSemprePopuladas.values().next().value;
      const indiceConflito = variantes.findIndex(
        (variante) => variantesSemprePopuladas.has(variante) && variante !== primeiraVariante
      );
      variantes.forEach((variante, idx) => {
        if (variantesSemprePopuladas.has(variante)) regrasInvalidas.add(idx);
      });
      const caminhoDestino = regras[indiceConflito]?.caminhoDestino;
      errosUx.push({
        local: `${prefixoLocal}[${indiceConflito}].caminhoDestino`,
        motivo: `Observation.value[x] permite apenas uma variante por recurso no FHIR R4 e há múltiplas variantes sempre preenchidas (${[...variantesSemprePopuladas].join(', ')}).`,
        severidade: 'ERRO',
        campoDestino: caminhoDestino,
        alvo: {
          recurso,
          sentido,
          indiceRegra: indiceConflito,
          caminhoDestino,
        },
      });
    } else if (variantesUsadas.size > 1) {
      const primeiraVariante = variantesUsadas.values().next().value;
      const indiceConflito = variantes.findIndex(
        (variante) => variantesUsadas.has(variante) && variante !== primeiraVariante
      );
      const caminhoDestino = regras[indiceConflito]?.caminhoDestino;
      avisosUx.push({
        local: `${prefixoLocal}[${indiceConflito}].caminhoDestino`,
        motivo: `Observation.value[x] permite apenas uma variante por recurso no FHIR R4 (encontradas: ${[...variantesUsadas].join(', ')}). Garanta que as regras sejam mutuamente exclusivas em tempo de execução.`,
        severidade: 'AVISO',
        campoDestino: caminhoDestino,
        alvo: {
          recurso,
          sentido,
          indiceRegra: indiceConflito,
          caminhoDestino,
        },
      });
    }
  }

  const pendentes: RequisitoObrigatorioFhir[] = [];
  for (const req of requisitos) {
    const candidatas = regras
      .map((regra, idx) => ({ regra, idx }))
      .filter(({ regra }) => caminhoFhirAtendeRequisito(regra.caminhoDestino.trim(), req));

    if (candidatas.length === 0) {
      pendentes.push(req);
      registrarAvisoBloqueante({
        local: req.caminhosAceitos.join(' ou '),
        motivo: `${req.rotulo}: campo obrigatório ainda não mapeado na coluna Recurso FHIR R4.`,
        severidade: 'AVISO',
        campoDestino: req.caminhosAceitos[0],
        alvo: { recurso, sentido, caminhoDestino: req.caminhosAceitos[0] },
      });
      continue;
    }

    const candidatasValidas = candidatas.filter(({ idx }) => !regrasInvalidas.has(idx));
    const atendido = candidatasValidas.some(({ regra }) => regra.obrigatorio === true);
    if (atendido) continue;

    pendentes.push(req);
    const candidataOpcional = candidatasValidas[0];
    if (candidataOpcional) {
      const { regra, idx } = candidataOpcional;
      registrarAvisoBloqueante({
        local: `${prefixoLocal}[${idx}].obrigatorio`,
        motivo: `${req.rotulo}: campo obrigatório do catálogo está mapeado como opcional (marque "Campo obrigatório na conversão").`,
        severidade: 'AVISO',
        campoDestino: regra.caminhoDestino,
        alvo: { recurso, sentido, indiceRegra: idx, caminhoDestino: regra.caminhoDestino },
      });
    }
  }

  return {
    mapeados: requisitos.length - pendentes.length,
    total: requisitos.length,
    pendentes,
    errosUx,
    avisosUx,
    avisosBloqueantesUx,
  };
}

export function coletarErrosSaidaFhirConfig(
  config: MapeamentoConfig,
  catalogo: CatalogoFhir = FHIR_CATALOG,
  recursoObrigatorioExtra?: RecursoFhir
): ErroValidacao[] {
  const recursosAlvo = new Set<RecursoFhir>(
    config.mapeamentos
      .filter((mapeamento) => mapeamento.toFHIR.length > 0)
      .map(({ recurso }) => recurso)
  );
  if (recursoObrigatorioExtra) {
    recursosAlvo.add(recursoObrigatorioExtra);
  }

  const erros: ErroValidacao[] = [];
  for (const recurso of recursosAlvo) {
    const resumo = avaliarPendenciasRecursoDetalhado(
      config,
      recurso,
      'LEGADO_PARA_FHIR',
      catalogo
    );
    erros.push(
      ...resumo.errosUx,
      ...resumo.avisosBloqueantesUx.map((aviso): ErroValidacao => ({ ...aviso, severidade: 'ERRO' }))
    );
  }
  return erros;
}

export function detectarChavesDuplicadas(linhas: LinhaTerminologiaUI[]): string[] {
  const vistas = new Set<string>();
  const duplicadas = new Set<string>();

  for (const l of linhas) {
    const chave = l.valorLegado.trim();
    if (!chave) continue;
    if (vistas.has(chave)) duplicadas.add(chave);
    vistas.add(chave);
  }

  return [...duplicadas];
}

export function criarTabelaInversa(tabelaOriginal: DominioValores): {
  tabelaInversa: DominioValores;
  colisoes: string[];
} {
  const equivalenciaInversa: Record<string, string> = {};
  const colisoes = new Set<string>();

  for (const [origem, destino] of Object.entries(tabelaOriginal.equivalencia)) {
    if (
      Object.prototype.hasOwnProperty.call(equivalenciaInversa, destino) &&
      equivalenciaInversa[destino] !== origem
    ) {
      colisoes.add(destino);
    }
    equivalenciaInversa[destino] = origem;
  }

  return {
    tabelaInversa: {
      nome: `${tabelaOriginal.nome}_inverso`,
      equivalencia: equivalenciaInversa,
    },
    colisoes: [...colisoes],
  };
}
