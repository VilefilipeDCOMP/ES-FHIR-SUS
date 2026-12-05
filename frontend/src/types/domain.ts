/** tipos de conversão suportados no editor do P3 (CT-03 / MotorConversao) */
export type TipoConversao = 'DIRETA' | 'DOMINIO' | 'CONSTANTE';

/** Tipos preservados na importação e executados pelo motor de conversão. */
export type TipoConversaoAvancada = 'TRANSFORMACAO' | 'EXPRESSAO';

export type SentidoTipo = 'LEGADO_PARA_FHIR' | 'FHIR_PARA_LEGADO';

/**
 * lista oficial dos 8 recursos definidos no P1 (D03), P2 e ConfigValidator.java.
 * Encounter não faz parte do projeto; o oitavo recurso é PractitionerRole.
 */
export const RECURSOS_OFICIAIS_FHIR = [
  'ServiceRequest',
  'Patient',
  'Practitioner',
  'PractitionerRole',
  'Organization',
  'DiagnosticReport',
  'Observation',
  'Specimen',
] as const;

export type RecursoFhir = (typeof RECURSOS_OFICIAIS_FHIR)[number];

export type RegraBase = {
  caminhoDestino: string;
  obrigatorio: boolean;
  condicaoObrigatoriedade?: string | null;
};

export type RegraDireta = RegraBase & {
  tipoConversao: 'DIRETA';
  caminhoOrigem: string;
  parametroConversao: null;
};

export type RegraDominio = RegraBase & {
  tipoConversao: 'DOMINIO';
  caminhoOrigem: string;
  parametroConversao: string;
};

export type RegraConstante = RegraBase & {
  tipoConversao: 'CONSTANTE';
  caminhoOrigem?: undefined;
  parametroConversao: string;
};

export type RegraEditavel = RegraDireta | RegraDominio | RegraConstante;

export type RegraAvancada = RegraBase & {
  tipoConversao: TipoConversaoAvancada;
  caminhoOrigem: string;
  parametroConversao: string;
};

export type RegraCampo = RegraEditavel | RegraAvancada;

export function temConversaoAvancada(regra: RegraCampo): regra is RegraAvancada {
  return regra.tipoConversao === 'TRANSFORMACAO' || regra.tipoConversao === 'EXPRESSAO';
}

export interface Mapeamento {
  recurso: RecursoFhir;
  /** regras FHIR -> Legado (SentidoConversao.TO_LEGADO) */
  toLegado: RegraCampo[];
  /** regras Legado -> FHIR (SentidoConversao.TO_FHIR) */
  toFHIR: RegraCampo[];
}

export interface DominioValores {
  nome: string;
  /** Map<codigoOrigem, codigoDestino> */
  equivalencia: Record<string, string>;
}

/** alias mantido por compatibilidade interna */
export type Tabela = DominioValores;

export interface MapeamentoConfig {
  mapeamentos: Mapeamento[];
  dominios: DominioValores[];
}
