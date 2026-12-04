import type {
  CadastroUsuarioPayload,
  ErroValidacao,
  IdentidadeUsuario,
  PaginaAuditoriaTransmissoes,
  PapelUsuario,
  RegistroAuditoriaConfig,
  RegistroAuditoriaTransmissao,
  ResumoUsuario,
} from '../types/ui';

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? '/api/config';
const API_ROOT = API_BASE.replace(/\/config\/?$/, '') || '/api';
const SESSION_AUTH_KEY = 'fhirsus_auth_basic_v1';
const SESSION_CSRF_KEY = 'fhirsus_csrf_token_v1';

export class NaoAutenticadoError extends Error {
  readonly status = 401;
  readonly codigo = 'NAO_AUTENTICADO';
  constructor(mensagem = 'Credenciais inválidas ou ausentes.') {
    super(mensagem);
    this.name = 'NaoAutenticadoError';
  }
}

export class AcessoNegadoError extends Error {
  readonly status = 403;
  readonly codigo = 'ACESSO_NEGADO';
  constructor(mensagem = 'Seu perfil não possui permissão para acessar este recurso.') {
    super(mensagem);
    this.name = 'AcessoNegadoError';
  }
}

export class GestaoUsuariosApiError extends Error {
  readonly status: number;
  readonly campo?: string;

  constructor(mensagem: string, status: number, campo?: string) {
    super(mensagem);
    this.name = 'GestaoUsuariosApiError';
    this.status = status;
    this.campo = campo;
  }
}

function ehObjetoPlano(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function ehPapelUsuario(v: unknown): v is PapelUsuario {
  return v === 'ADMINISTRADOR' || v === 'EDITOR';
}

async function lerJsonSeguro<T>(res: Response): Promise<T | null> {
  if (res.status === 204) return null;
  const raw = await res.text();
  if (!raw.trim()) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function codificarBasicAuth(usuario: string, senha: string): string {
  const bytes = new TextEncoder().encode(`${usuario}:${senha}`);
  let binario = '';
  for (const byte of bytes) {
    binario += String.fromCharCode(byte);
  }
  return `Basic ${btoa(binario)}`;
}

let credencialMemoria: string | null = null;
let tokenCsrfMemoria: string | null = null;
const ouvintesSessaoInvalida = new Set<(motivo: string) => void>();

export function obterCabecalhoAuth(): string | null {
  if (credencialMemoria) return credencialMemoria;
  try {
    return sessionStorage.getItem(SESSION_AUTH_KEY);
  } catch {
    return null;
  }
}

export function obterTokenCsrf(): string | null {
  if (tokenCsrfMemoria) return tokenCsrfMemoria;
  try {
    return sessionStorage.getItem(SESSION_CSRF_KEY);
  } catch {
    return null;
  }
}

export function definirTokenCsrf(token: string | null): void {
  tokenCsrfMemoria = token;
  try {
    if (token) sessionStorage.setItem(SESSION_CSRF_KEY, token);
    else sessionStorage.removeItem(SESSION_CSRF_KEY);
  } catch {
    // mantém em memória caso sessionStorage esteja indisponível
  }
}

export function definirCredencialBasic(cabecalho: string): void {
  credencialMemoria = cabecalho;
  try {
    sessionStorage.setItem(SESSION_AUTH_KEY, cabecalho);
  } catch {
    // mantém em memória caso sessionStorage esteja indisponível
  }
}

export function limparCredencialBasic(): void {
  credencialMemoria = null;
  tokenCsrfMemoria = null;
  try {
    sessionStorage.removeItem(SESSION_AUTH_KEY);
    sessionStorage.removeItem(SESSION_CSRF_KEY);
  } catch {
    // ignora falha de acesso ao sessionStorage
  }
}

export function inscreverSessaoInvalida(ouvinte: (motivo: string) => void): () => void {
  ouvintesSessaoInvalida.add(ouvinte);
  return () => {
    ouvintesSessaoInvalida.delete(ouvinte);
  };
}

export function notificarSessaoInvalida(motivo: string): void {
  limparCredencialBasic();
  for (const ouvinte of ouvintesSessaoInvalida) {
    ouvinte(motivo);
  }
}

export function extrairErrosOperationOutcome(
  body: unknown,
  status: number
): ErroValidacao[] | null {
  if (!ehObjetoPlano(body) || body.resourceType !== 'OperationOutcome' || !Array.isArray(body.issue)) {
    return null;
  }

  const localPadrao =
    status === 401
      ? 'Não autenticado (HTTP 401)'
      : status === 403
      ? 'Acesso negado (HTTP 403)'
      : `OperationOutcome (HTTP ${status})`;

  const motivoPadrao =
    status === 401
      ? 'Credenciais inválidas ou ausentes.'
      : status === 403
      ? 'Seu perfil não possui permissão para executar esta operação.'
      : 'Erro retornado pelo servidor.';

  const extraidos = body.issue
    .filter(ehObjetoPlano)
    .map((item): ErroValidacao => {
      const expressoes = Array.isArray(item.expression) ? item.expression : [];
      const expressao = typeof expressoes[0] === 'string' && expressoes[0].trim()
        ? expressoes[0].trim()
        : undefined;
      const details = ehObjetoPlano(item.details) && typeof item.details.text === 'string'
        ? item.details.text
        : undefined;
      const diagnostics = typeof item.diagnostics === 'string' && item.diagnostics.trim()
        ? item.diagnostics.trim()
        : details?.trim() || motivoPadrao;
      const severidade =
        item.severity === 'warning' || item.severity === 'information' ? 'AVISO' : 'ERRO';

      return {
        local: expressao ?? localPadrao,
        motivo: diagnostics,
        severidade,
      };
    });

  if (extraidos.length > 0) return extraidos;

  return [
    {
      local: localPadrao,
      motivo: motivoPadrao,
      severidade: 'ERRO',
    },
  ];
}

export function extrairMensagemErroAuth(body: unknown, status: 401 | 403): string {
  const doOutcome = extrairErrosOperationOutcome(body, status)?.[0]?.motivo;
  if (doOutcome) return doOutcome;
  if (ehObjetoPlano(body)) {
    if (typeof body.mensagem === 'string' && body.mensagem.trim()) return body.mensagem.trim();
    if (typeof body.message === 'string' && body.message.trim()) return body.message.trim();
  }
  return status === 401
    ? 'Credenciais inválidas ou ausentes.'
    : 'Seu perfil não possui permissão para acessar este recurso.';
}

function extrairIdentidade(body: unknown): IdentidadeUsuario | null {
  if (!ehObjetoPlano(body)) return null;
  if (typeof body.usuario !== 'string' || !body.usuario.trim()) return null;
  if (!ehPapelUsuario(body.papel)) return null;
  return {
    usuario: body.usuario.trim(),
    papel: body.papel,
  };
}

function extrairResumoUsuario(item: unknown): ResumoUsuario | null {
  if (!ehObjetoPlano(item)) return null;
  if (typeof item.id !== 'number' || !Number.isFinite(item.id)) return null;
  if (typeof item.login !== 'string' || !item.login.trim()) return null;
  if (!ehPapelUsuario(item.papel)) return null;
  if (typeof item.ativo !== 'boolean') return null;
  return {
    id: item.id,
    login: item.login,
    papel: item.papel,
    ativo: item.ativo,
  };
}

export interface AuthGateway {
  modoAutenticacaoAtivo: boolean;
  autenticar(usuario: string, senha: string): Promise<IdentidadeUsuario>;
  restaurarSessao(): Promise<IdentidadeUsuario | null>;
  sair(): void;
  consultarAuditoria(): Promise<RegistroAuditoriaConfig[]>;
  consultarTransmissoes(pagina?: number): Promise<PaginaAuditoriaTransmissoes>;
  listarUsuarios(): Promise<ResumoUsuario[]>;
  cadastrarUsuario(dados: CadastroUsuarioPayload): Promise<ResumoUsuario>;
  desativarUsuario(id: number): Promise<ResumoUsuario>;
}

const emAmbienteDeTeste = import.meta.env.MODE === 'test';
const usarMock = emAmbienteDeTeste || import.meta.env.VITE_USE_MOCK_API === 'true';

function montarHeadersAuth(
  cabecalho: string | null,
  opcoes: { comJson?: boolean; comCsrf?: boolean } = {}
): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
  };
  if (opcoes.comJson) headers['Content-Type'] = 'application/json';
  if (cabecalho) headers.Authorization = cabecalho;
  if (opcoes.comCsrf) {
    const csrf = obterTokenCsrf();
    if (csrf) headers['X-XSRF-TOKEN'] = csrf;
  }
  return headers;
}

async function executarRequisicaoAuth(
  caminho: string,
  opcoes: {
    method?: 'GET' | 'POST' | 'PATCH';
    body?: unknown;
    comCsrf?: boolean;
    mensagemFalhaPadrao: string;
    tratarOutcomeEmErro?: boolean;
  }
): Promise<unknown> {
  const cabecalho = obterCabecalhoAuth();
  const comJson = opcoes.body !== undefined;
  const headers = montarHeadersAuth(cabecalho, {
    comJson,
    comCsrf: opcoes.comCsrf,
  });

  const init: RequestInit = { headers };
  if (opcoes.method && opcoes.method !== 'GET') init.method = opcoes.method;
  if (comJson) init.body = JSON.stringify(opcoes.body);

  const res = await fetch(`${API_ROOT}${caminho}`, init);
  const novoCsrf = res.headers.get('X-XSRF-TOKEN');
  if (novoCsrf) definirTokenCsrf(novoCsrf);

  const body = await lerJsonSeguro<unknown>(res);
  if (res.status === 401) {
    const msg = extrairMensagemErroAuth(body, 401);
    if (cabecalho) notificarSessaoInvalida(msg);
    throw new NaoAutenticadoError(msg);
  }
  if (res.status === 403) {
    throw new AcessoNegadoError(extrairMensagemErroAuth(body, 403));
  }
  if (!res.ok) {
    if (opcoes.tratarOutcomeEmErro) {
      const outcome = extrairErrosOperationOutcome(body, res.status)?.[0];
      if (outcome) {
        const campo = outcome.local.startsWith('OperationOutcome') ? undefined : outcome.local;
        throw new GestaoUsuariosApiError(outcome.motivo, res.status, campo);
      }
      if (ehObjetoPlano(body)) {
        const msg =
          typeof body.mensagem === 'string' && body.mensagem.trim()
            ? body.mensagem.trim()
            : typeof body.message === 'string' && body.message.trim()
            ? body.message.trim()
            : null;
        if (msg) throw new GestaoUsuariosApiError(msg, res.status);
      }
    }
    throw new Error(`${opcoes.mensagemFalhaPadrao} (HTTP ${res.status}).`);
  }

  return body;
}

export const httpAuthApi: AuthGateway = {
  modoAutenticacaoAtivo: !usarMock,

  async autenticar(usuario: string, senha: string): Promise<IdentidadeUsuario> {
    const cabecalho = codificarBasicAuth(usuario.trim(), senha);
    const res = await fetch(`${API_ROOT}/auth/me`, {
      headers: montarHeadersAuth(cabecalho),
    });

    const body = await lerJsonSeguro<unknown>(res);
    if (res.status === 401) {
      throw new NaoAutenticadoError(extrairMensagemErroAuth(body, 401));
    }
    if (res.status === 403) {
      throw new AcessoNegadoError(extrairMensagemErroAuth(body, 403));
    }
    if (!res.ok) {
      throw new Error(`Falha ao verificar credenciais (HTTP ${res.status}).`);
    }

    const identidade = extrairIdentidade(body);
    if (!identidade) {
      throw new Error('Resposta de /api/auth/me fora do contrato esperado.');
    }

    definirCredencialBasic(cabecalho);
    definirTokenCsrf(res.headers.get('X-XSRF-TOKEN'));
    return identidade;
  },

  async restaurarSessao(): Promise<IdentidadeUsuario | null> {
    const cabecalho = obterCabecalhoAuth();
    if (!cabecalho) return null;

    const res = await fetch(`${API_ROOT}/auth/me`, {
      headers: montarHeadersAuth(cabecalho),
    });

    if (res.status === 401 || res.status === 403) {
      limparCredencialBasic();
      return null;
    }
    if (!res.ok) {
      throw new Error(`Falha ao restaurar sessão (HTTP ${res.status}).`);
    }

    const body = await lerJsonSeguro<unknown>(res);
    const identidade = extrairIdentidade(body);
    if (!identidade) {
      limparCredencialBasic();
      return null;
    }

    const novoCsrf = res.headers.get('X-XSRF-TOKEN');
    if (novoCsrf) definirTokenCsrf(novoCsrf);
    return identidade;
  },

  sair(): void {
    limparCredencialBasic();
  },

  async consultarAuditoria(): Promise<RegistroAuditoriaConfig[]> {
    const body = await executarRequisicaoAuth('/auditoria', {
      mensagemFalhaPadrao: 'Falha ao consultar auditoria',
    });

    if (!Array.isArray(body)) {
      throw new Error('Resposta de /api/auditoria fora do contrato esperado.');
    }

    return body.filter(ehObjetoPlano).map((item) => ({
      datahora: typeof item.datahora === 'string' ? item.datahora : '',
      versaoAtual: typeof item.versaoAtual === 'number' ? item.versaoAtual : 0,
      versaoAnterior: typeof item.versaoAnterior === 'number' ? item.versaoAnterior : null,
      responsavel: typeof item.responsavel === 'string' ? item.responsavel : '',
    }));
  },

  async consultarTransmissoes(pagina = 0): Promise<PaginaAuditoriaTransmissoes> {
    const paginaNormalizada = Number.isInteger(pagina) && pagina >= 0 ? pagina : 0;
    const body = await executarRequisicaoAuth(
      `/auditoria/transmissoes?page=${paginaNormalizada}`,
      {
        mensagemFalhaPadrao: 'Falha ao consultar auditoria de transmissões',
      }
    );

    if (!ehObjetoPlano(body) || !Array.isArray(body.content)) {
      throw new Error('Resposta de /api/auditoria/transmissoes fora do contrato esperado.');
    }

    const content: RegistroAuditoriaTransmissao[] = body.content
      .filter(ehObjetoPlano)
      .map((item) => ({
        id: typeof item.id === 'string' ? item.id : '',
        ocorridoEm: typeof item.ocorridoEm === 'string' ? item.ocorridoEm : '',
        versaoConfiguracao:
          typeof item.versaoConfiguracao === 'number' && Number.isFinite(item.versaoConfiguracao)
            ? item.versaoConfiguracao
            : null,
        statusHttp:
          typeof item.statusHttp === 'number' && Number.isFinite(item.statusHttp)
            ? item.statusHttp
            : null,
        etapaFalha:
          typeof item.etapaFalha === 'string' && item.etapaFalha.trim() ? item.etapaFalha : null,
        codigoFalha:
          typeof item.codigoFalha === 'string' && item.codigoFalha.trim() ? item.codigoFalha : null,
      }));

    const pageObj = ehObjetoPlano(body.page) ? body.page : null;
    const size =
      pageObj && typeof pageObj.size === 'number' && Number.isFinite(pageObj.size)
        ? pageObj.size
        : 50;
    const number =
      pageObj && typeof pageObj.number === 'number' && Number.isFinite(pageObj.number)
        ? pageObj.number
        : paginaNormalizada;
    const totalElements =
      pageObj && typeof pageObj.totalElements === 'number' && Number.isFinite(pageObj.totalElements)
        ? pageObj.totalElements
        : content.length;
    const totalPages =
      pageObj && typeof pageObj.totalPages === 'number' && Number.isFinite(pageObj.totalPages)
        ? pageObj.totalPages
        : content.length > 0
        ? 1
        : 0;

    return {
      content,
      page: {
        size,
        number,
        totalElements,
        totalPages,
      },
    };
  },

  async listarUsuarios(): Promise<ResumoUsuario[]> {
    const body = await executarRequisicaoAuth('/usuarios', {
      mensagemFalhaPadrao: 'Falha ao listar contas de usuários',
      tratarOutcomeEmErro: true,
    });

    if (!Array.isArray(body)) {
      throw new Error('Resposta de /api/usuarios fora do contrato esperado.');
    }

    return body
      .map(extrairResumoUsuario)
      .filter((item): item is ResumoUsuario => item !== null);
  },

  async cadastrarUsuario(dados: CadastroUsuarioPayload): Promise<ResumoUsuario> {
    const body = await executarRequisicaoAuth('/usuarios', {
      method: 'POST',
      comCsrf: true,
      body: {
        login: dados.login,
        senha: dados.senha,
        papel: dados.papel,
      },
      mensagemFalhaPadrao: 'Falha ao cadastrar conta de usuário',
      tratarOutcomeEmErro: true,
    });

    const usuario = extrairResumoUsuario(body);
    if (!usuario) {
      throw new Error('Resposta de cadastro em /api/usuarios fora do contrato esperado.');
    }
    return usuario;
  },

  async desativarUsuario(id: number): Promise<ResumoUsuario> {
    const body = await executarRequisicaoAuth(`/usuarios/${id}/desativar`, {
      method: 'PATCH',
      comCsrf: true,
      mensagemFalhaPadrao: 'Falha ao desativar conta de usuário',
      tratarOutcomeEmErro: true,
    });

    const usuario = extrairResumoUsuario(body);
    if (!usuario) {
      throw new Error('Resposta de desativação em /api/usuarios fora do contrato esperado.');
    }
    return usuario;
  },
};

export const authGateway: AuthGateway = httpAuthApi;
