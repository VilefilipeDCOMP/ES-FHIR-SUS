import jsonata from 'jsonata';
import { FHIR_CATALOG, type RequisitoObrigatorioFhir } from '../data/fhirCatalog';
import {
  RECURSOS_OFICIAIS_FHIR,
  type DominioValores,
  type TipoConversao,
  type TipoConversaoAvancada,
} from '../types/domain';
import type { ErroValidacao } from '../types/ui';
import { caminhoFhirAtendeRequisito } from './mappingValidation';

type Sentido = 'toFHIR' | 'toLegado';

interface RegraParaValidacao {
  caminhoOrigem?: string | null;
  caminhoDestino?: string | null;
  tipoConversao: TipoConversao | TipoConversaoAvancada;
  parametroConversao: string | null;
  obrigatorio: boolean;
  condicaoObrigatoriedade?: string | null;
}

type MapeamentoParaValidacao = { recurso: string } & Record<Sentido, readonly RegraParaValidacao[]>;
type CampoObrigatorioFhir = string | RequisitoObrigatorioFhir;

export interface ResumoValidacaoPorSentido {
  texto: string;
  percentual: number;
  totalErros: number;
  totalAvisos: number;
  erros: ErroValidacao[];
  avisos: ErroValidacao[];
}

const FHIR_DATE_TIME = 'FHIR_DATE_TIME';
const CHAMADA_FORMATAR_DATA = /^formatar_data\((.*)\)$/;
const ARGUMENTO_FORMATAR_DATA = /\s*(?:"((?:[^"]|"")*)"|([^",()]+?))\s*(,|$)/y;
const LETRAS_PADRAO_DATA = new Set('GyYuQqMLwWdDFEcahKkHmsSAnNVzOXxZpB');
const OFFSET_NUMERICO_ZONA =
  '(?:[+-](?:\\d|(?:0\\d|1[0-7])(?:[0-5]\\d(?:[0-5]\\d)?|:[0-5]\\d(?::[0-5]\\d)?)?|18(?:00(?:00)?|:00(?::00)?)?))';
const FUSO_FIXO_MOTOR = new RegExp(`^(?:Z|${OFFSET_NUMERICO_ZONA}|(?:UTC|GMT|UT)(?:${OFFSET_NUMERICO_ZONA})?)$`);

interface PadraoAnalisado {
  temDataCompleta: boolean;
  podeTerHora: boolean;
  exigeHora: boolean;
  podeTerFuso: boolean;
  exigeFuso: boolean;
}

const PADRAO_FHIR: PadraoAnalisado = {
  temDataCompleta: true,
  podeTerHora: true,
  exigeHora: true,
  podeTerFuso: true,
  exigeFuso: true,
};

function lerArgumentosFormatacao(texto: string): { argumentos?: string[]; erro?: string } {
  const argumentos: string[] = [];
  const regex = new RegExp(ARGUMENTO_FORMATAR_DATA.source, 'y');
  let inicio = 0;

  while (true) {
    regex.lastIndex = inicio;
    const match = regex.exec(texto);
    if (!match) {
      return { erro: 'Argumentos inválidos na chamada de formatação.' };
    }

    const valor = match[1] === undefined ? match[2]!.trim() : match[1].replace(/""/g, '"');
    if (!valor.trim()) {
      return { erro: 'Os argumentos da formatação não podem estar vazios.' };
    }

    argumentos.push(valor);
    inicio = regex.lastIndex;
    if (match[3] !== ',') break;
  }

  return { argumentos };
}

function fusoHorarioValido(nome: string): boolean {
  const zona = nome.trim();
  if (!zona) return false;
  if (FUSO_FIXO_MOTOR.test(zona)) return true;

  try {
    new Intl.DateTimeFormat(undefined, { timeZone: zona });
    return true;
  } catch {
    return false;
  }
}

function lerFusos(argumentos: string[]): { origem: string | null; destino: string | null; erro?: string } {
  let origem: string | null = null;
  let destino: string | null = null;

  for (let i = 0; i < argumentos.length; i++) {
    const argumento = argumentos[i]!;
    if (argumento.startsWith('zonaDestino=') && destino === null) {
      const zona = argumento.slice('zonaDestino='.length).trim();
      if (!fusoHorarioValido(zona)) return { origem, destino, erro: `Fuso inválido: ${zona}` };
      destino = zona;
    } else if (argumento.startsWith('zonaOrigem=') && origem === null) {
      const zona = argumento.slice('zonaOrigem='.length).trim();
      if (!fusoHorarioValido(zona)) return { origem, destino, erro: `Fuso inválido: ${zona}` };
      origem = zona;
    } else if (i === 0 && !argumento.includes('=')) {
      const zona = argumento.trim();
      if (!fusoHorarioValido(zona)) return { origem, destino, erro: `Fuso inválido: ${zona}` };
      origem = zona;
    } else {
      return { origem, destino, erro: 'Informe zonaOrigem e zonaDestino no máximo uma vez.' };
    }
  }

  return { origem, destino };
}

function analisarPadraoData(
  formato: string,
  validarHoraEstrita: boolean
): { padrao?: PadraoAnalisado; erro?: string } {
  let emAspas = false;
  let profundidadeOpcional = 0;
  const niveis: Array<[boolean, boolean, boolean, boolean]> = [[false, false, false, false]];

  let temAno = false;
  let temDia = false;
  let podeTerHora = false;
  let exigeHora = false;
  let podeTerFuso = false;
  let exigeFuso = false;

  for (let i = 0; i < formato.length; i++) {
    const c = formato[i]!;
    if (c === "'") {
      if (i + 1 < formato.length && formato[i + 1] === "'") {
        i++;
      } else {
        emAspas = !emAspas;
      }
      continue;
    }
    if (emAspas) continue;

    if (c === '[') {
      profundidadeOpcional++;
      niveis.push([false, false, false, false]);
      continue;
    }
    if (c === ']') {
      profundidadeOpcional--;
      if (profundidadeOpcional < 0) {
        return { erro: 'Colchete de fechamento "]" sem abertura no padrão de data.' };
      }
      const fechado = niveis.pop()!;
      const pai = niveis[niveis.length - 1]!;
      if (fechado[0] && !fechado[1]) pai[0] = true;
      if (fechado[2] && !fechado[3]) pai[2] = true;
      continue;
    }
    if (c === '#' || c === '{' || c === '}') {
      return { erro: `Caractere reservado "${c}" inválido no padrão de data.` };
    }

    if (/[A-Za-z]/.test(c)) {
      if (!LETRAS_PADRAO_DATA.has(c)) {
        return { erro: `Letra de padrão desconhecida "${c}" no padrão de data.` };
      }
      if (c === 'p') {
        while (i + 1 < formato.length && formato[i + 1] === 'p') i++;
        const proximo = formato[i + 1];
        if (!proximo || !LETRAS_PADRAO_DATA.has(proximo) || proximo === 'p') {
          return { erro: 'O modificador de preenchimento "p" exige uma letra de padrão na sequência.' };
        }
        continue;
      }
    }

    const atual = niveis[niveis.length - 1]!;
    if (c === 'y') {
      atual[0] = true;
      temAno = true;
    } else if (c === 'G') {
      atual[1] = true;
    } else if (c === 'u' || c === 'Y') {
      temAno = true;
    } else if (c === 'd' || c === 'D' || c === 'E' || c === 'e' || c === 'c') {
      temDia = true;
    } else if (c === 'h' || c === 'K') {
      atual[2] = true;
      podeTerHora = true;
      if (profundidadeOpcional === 0) exigeHora = true;
    } else if (c === 'a') {
      atual[3] = true;
      if (profundidadeOpcional === 0) exigeHora = true;
    } else if (c === 'H' || c === 'k' || c === 'A' || c === 'N') {
      podeTerHora = true;
      if (profundidadeOpcional === 0) exigeHora = true;
    } else if (c === 'm' || c === 's' || c === 'S' || c === 'n' || c === 'B') {
      if (profundidadeOpcional === 0) exigeHora = true;
    } else if (c === 'V' || c === 'z' || c === 'O' || c === 'X' || c === 'x' || c === 'Z') {
      podeTerFuso = true;
      if (profundidadeOpcional === 0) exigeFuso = true;
    }
  }

  if (emAspas) {
    return { erro: 'Aspas simples não fechadas no padrão de data.' };
  }
  if (profundidadeOpcional !== 0) {
    return { erro: 'Colchete opcional "[" não fechado no padrão de data.' };
  }

  const raiz = niveis[0]!;
  if (raiz[0] && !raiz[1]) {
    return { erro: "Padrão incompatível com modo estrito: use 'uuuu' para ano ou inclua a era 'G'." };
  }
  if (validarHoraEstrita && raiz[2] && !raiz[3]) {
    return { erro: "Padrão de origem incompatível com modo estrito: use 'HH' ou inclua o marcador 'a' (AM/PM)." };
  }

  return {
    padrao: {
      temDataCompleta: temAno && temDia,
      podeTerHora,
      exigeHora,
      podeTerFuso,
      exigeFuso,
    },
  };
}

export function validarParametroTransformacao(parametro: string): string | null {
  const nome = parametro.trim();
  if (!nome) {
    return 'Informe a transformação em parametroConversao.';
  }
  if (nome === 'apenas_numeros' || nome === 'para_decimal') {
    return null;
  }

  const chamada = CHAMADA_FORMATAR_DATA.exec(nome);
  if (!chamada) {
    return 'Informe uma transformação do catálogo ou uma chamada formatar_data(...).';
  }

  const leitura = lerArgumentosFormatacao(chamada[1]!);
  if (leitura.erro || !leitura.argumentos) {
    return leitura.erro ?? 'Argumentos inválidos na chamada de formatação.';
  }

  const argumentos = leitura.argumentos;
  if (argumentos.length < 2 || argumentos.length > 4) {
    return 'Informe os formatos de origem e destino e os fusos opcionais.';
  }

  const formatoOrigem = argumentos[0]!;
  const formatoDestino = argumentos[1]!;
  const origemFhir = formatoOrigem === FHIR_DATE_TIME;
  const destinoFhir = formatoDestino === FHIR_DATE_TIME;

  const origemAnalise = origemFhir ? { padrao: PADRAO_FHIR } : analisarPadraoData(formatoOrigem, true);
  if (origemAnalise.erro || !origemAnalise.padrao) {
    return origemAnalise.erro ?? 'Formato de origem inválido.';
  }

  const destinoAnalise = destinoFhir ? { padrao: PADRAO_FHIR } : analisarPadraoData(formatoDestino, false);
  if (destinoAnalise.erro || !destinoAnalise.padrao) {
    return destinoAnalise.erro ?? 'Formato de destino inválido.';
  }

  const zonas = lerFusos(argumentos.slice(2));
  if (zonas.erro) {
    return zonas.erro;
  }

  const origem = origemAnalise.padrao;
  const destino = destinoAnalise.padrao;

  if (!origem.temDataCompleta) {
    return 'O formato de origem deve conter ano e dia.';
  }
  if (destinoFhir && !origem.podeTerHora) {
    return 'O destino FHIR_DATE_TIME exige formato de origem com data e hora.';
  }
  if ((zonas.origem !== null || zonas.destino !== null) && !origem.podeTerHora) {
    return 'Fusos de origem ou destino exigem formato de origem com hora.';
  }
  if (!origem.podeTerHora && (destino.exigeHora || destino.exigeFuso)) {
    return 'O formato de destino exige hora ou fuso ausentes na origem.';
  }
  if ((destinoFhir || zonas.destino !== null || destino.exigeFuso) && !origem.podeTerFuso && zonas.origem === null) {
    return 'Informe zonaOrigem ou inclua fuso/offset no formato de origem.';
  }

  return null;
}

export function sintaxeJsonataValida(expressao: string): boolean {
  if (!expressao.trim() || expressao.length > 2_048) return false;
  try {
    jsonata(expressao);
    return true;
  } catch {
    return false;
  }
}

export function validarMapeamentoPorSentido(
  mapeamento: MapeamentoParaValidacao,
  sentido: Sentido,
  dominios: readonly DominioValores[],
  camposObrigatoriosFhir?: readonly CampoObrigatorioFhir[]
): ResumoValidacaoPorSentido {
  const regras = mapeamento[sentido];
  const destinoFhir = sentido === 'toFHIR';
  const contexto = `${mapeamento.recurso}.${sentido}`;
  const recurso = RECURSOS_OFICIAIS_FHIR.find((nome) => nome === mapeamento.recurso);
  const sentidoEditor = destinoFhir ? 'LEGADO_PARA_FHIR' : 'FHIR_PARA_LEGADO';
  const nomesDominios = new Set(dominios.map(({ nome }) => nome.trim()));
  const erros: ErroValidacao[] = [];
  const avisos: ErroValidacao[] = [];
  const ocorrenciasDestino = new Map<string, number>();

  for (const regra of regras) {
    const destino = regra.caminhoDestino?.trim();
    if (destino) ocorrenciasDestino.set(destino, (ocorrenciasDestino.get(destino) ?? 0) + 1);
  }

  let regrasValidas = 0;
  let totalObrigatorias = 0;

  regras.forEach((regra, indiceRegra) => {
    const errosAntesDaRegra = erros.length;
    const destino = regra.caminhoDestino?.trim();
    const parametro = regra.parametroConversao?.trim();
    const condicao = regra.condicaoObrigatoriedade?.trim();
    const tipo = regra.tipoConversao;

    const registrar = (severidade: ErroValidacao['severidade'], campo: keyof RegraParaValidacao, motivo: string) => {
      const lista = severidade === 'ERRO' ? erros : avisos;
      lista.push({
        local: `${contexto}[${indiceRegra}].${campo}`,
        motivo,
        severidade,
        campoDestino: destino,
        alvo: recurso ? { recurso, sentido: sentidoEditor, indiceRegra, caminhoDestino: destino } : undefined,
      });
    };

    if (!regra.caminhoOrigem?.trim() && tipo !== 'CONSTANTE') {
      registrar('ERRO', 'caminhoOrigem', 'O caminho de origem é obrigatório, exceto em CONSTANTE.');
    }
    if (!destino) {
      registrar('ERRO', 'caminhoDestino', 'O caminho de destino é obrigatório.');
    } else if ((ocorrenciasDestino.get(destino) ?? 0) > 1) {
      registrar(destinoFhir ? 'AVISO' : 'ERRO', 'caminhoDestino', `O destino "${destino}" é usado por mais de uma regra.`);
    }

    if (tipo === 'DIRETA') {
      if (parametro) registrar('AVISO', 'parametroConversao', 'A conversão DIRETA dispensa parâmetro.');
    } else if (!parametro) {
      registrar('ERRO', 'parametroConversao', `O parâmetro é obrigatório em ${tipo}.`);
    } else if (tipo === 'DOMINIO' && !nomesDominios.has(parametro)) {
      registrar('ERRO', 'parametroConversao', `O domínio "${parametro}" não existe.`);
    } else if (tipo === 'TRANSFORMACAO') {
      const erroTransformacao = validarParametroTransformacao(parametro);
      if (erroTransformacao) registrar('ERRO', 'parametroConversao', erroTransformacao);
    } else if (tipo === 'EXPRESSAO' && !sintaxeJsonataValida(parametro)) {
      registrar('ERRO', 'parametroConversao', 'Sintaxe JSONata inválida na expressão de conversão.');
    }

    if (condicao && !sintaxeJsonataValida(condicao)) {
      registrar('ERRO', 'condicaoObrigatoriedade', 'Sintaxe JSONata inválida na condição de obrigatoriedade.');
    }
    if (condicao && !regra.obrigatorio && !destinoFhir) {
      registrar('AVISO', 'condicaoObrigatoriedade', 'O motor ignora a condição de obrigatoriedade em regras opcionais.');
    }

    if (regra.obrigatorio) totalObrigatorias++;
    if (erros.length === errosAntesDaRegra) regrasValidas++;
  });

  let texto: string;
  let percentual: number;

  if (destinoFhir) {
    const destinosFhir = [...ocorrenciasDestino.keys()];
    const requisitos = camposObrigatoriosFhir ?? (recurso ? FHIR_CATALOG[recurso].requisitos : []);
    let mapeados = 0;
    for (const campo of requisitos) {
      const requisito = typeof campo === 'string' ? { caminhosAceitos: [campo] } : campo;
      if (destinosFhir.some((destino) => caminhoFhirAtendeRequisito(destino, requisito))) {
        mapeados++;
      } else {
        const caminhos = requisito.caminhosAceitos;
        erros.push({
          local: `${contexto} (${caminhos.join(' ou ')})`,
          motivo: 'Campo obrigatório ainda não mapeado na coluna Recurso FHIR R4.',
          severidade: 'ERRO',
          campoDestino: caminhos[0],
          alvo: recurso ? { recurso, sentido: sentidoEditor } : undefined,
        });
      }
    }
    const total = requisitos.length;
    texto = `${mapeados} de ${total} campos obrigatórios do FHIR mapeados`;
    percentual = total === 0 ? 100 : Math.round((mapeados / total) * 100);
  } else {
    const obrigatorias = totalObrigatorias === 1 ? 'obrigatória' : 'obrigatórias';
    texto = regras.length === 0
      ? 'Nenhuma regra configurada'
      : `${regrasValidas} de ${regras.length} regras prontas (${totalObrigatorias} ${obrigatorias})`;
    percentual = regras.length === 0 ? 0 : Math.round((regrasValidas / regras.length) * 100);
  }

  return { texto, percentual, totalErros: erros.length, totalAvisos: avisos.length, erros, avisos };
}
