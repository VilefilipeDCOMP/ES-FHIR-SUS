import type { RecursoFhir, SentidoTipo } from './domain';

export type TipoDadoCampo = 'string' | 'number' | 'boolean' | 'object' | 'array' | 'null';

export type ContextoTesteKey = `${RecursoFhir}:${SentidoTipo}`;

export interface CampoLegado {
  /** caminho em dot notation (ex.: numeroPedido, codigoExame, situacao, resultado) */
  caminho: string;
  /** caminho JSONPath correspondente para leitura na origem (ex.: $.numeroPedido) */
  caminhoJsonPath?: string;
  valorExemplo: string;
  tipo?: TipoDadoCampo;
  manual?: boolean;
}

export interface CampoFhirSpec {
  /** caminho relativo ao recurso em Dot Notation com índices (ex.: identifier[0].value, code.coding[0].code) */
  caminho: string;
  descricao: string;
  tipo: string;
}

export interface LinhaTerminologiaUI {
  id: string;
  valorLegado: string;
  codigoFhir: string;
  /** auxílio visual apenas na UI; não serializado em DominioValores.equivalencia */
  rotulo: string;
}

/** localização estruturada para permitir navegação direta ao erro em outra aba/recurso */
export interface AlvoNavegacaoErro {
  recurso?: RecursoFhir;
  sentido?: SentidoTipo;
  indiceRegra?: number;
  caminhoDestino?: string;
  nomeDominio?: string;
}

/** RF013: cada erro informa explicitamente local e motivo */
export interface ErroValidacao {
  local: string;
  motivo: string;
  severidade: 'ERRO' | 'AVISO';
  campoDestino?: string;
  alvo?: AlvoNavegacaoErro;
}

export type EstadoConexaoApi = 'SINCRONIZADO' | 'SEM_CONFIG_ATIVA' | 'ERRO_CONSULTA';

export type OrigemResultado = 'MOTOR' | 'PREVIA_LOCAL';

export type PapelUsuario = 'ADMINISTRADOR' | 'EDITOR';

export interface IdentidadeUsuario {
  usuario: string;
  papel: PapelUsuario;
}

export interface RegistroAuditoriaConfig {
  datahora: string;
  versaoAtual: number;
  versaoAnterior: number | null;
  responsavel: string;
}

export interface RegistroAuditoriaTransmissao {
  id: string;
  ocorridoEm: string;
  versaoConfiguracao: number | null;
  statusHttp: number | null;
  etapaFalha: string | null;
  codigoFalha: string | null;
}

export interface MetadadosPaginacao {
  size: number;
  number: number;
  totalElements: number;
  totalPages: number;
}

export interface PaginaAuditoriaTransmissoes {
  content: RegistroAuditoriaTransmissao[];
  page: MetadadosPaginacao;
}

export interface ResumoUsuario {
  id: number;
  login: string;
  papel: PapelUsuario;
  ativo: boolean;
}

export interface CadastroUsuarioPayload {
  login: string;
  senha: string;
  papel: PapelUsuario;
}

export interface ResumoVersaoConfig {
  versao: number;
  ativa: boolean;
  validada: boolean;
  criadoEm: string;
  criadoPor: string;
}

export interface ResultadoOperacao {
  acao: 'TESTAR' | 'VALIDAR' | 'SALVAR' | 'IMPORTAR' | 'REATIVAR';
  sucesso: boolean;
  timestamp: string;
  mensagemResumo: string;
  erros: ErroValidacao[];
  avisos: ErroValidacao[];
  payloadSaida?: Record<string, unknown>;
  origem?: OrigemResultado;
}

export type ResultadoAcaoLocal = { ok: true } | { ok: false; erro: string };
