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
