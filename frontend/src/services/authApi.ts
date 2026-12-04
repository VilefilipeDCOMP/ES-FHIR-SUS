import type {
  ErroValidacao,
  IdentidadeUsuario,
  PapelUsuario,
  RegistroAuditoriaConfig,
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

export interface AuthGateway {
  modoAutenticacaoAtivo: boolean;
  autenticar(usuario: string, senha: string): Promise<IdentidadeUsuario>;
  restaurarSessao(): Promise<IdentidadeUsuario | null>;
  sair(): void;
  consultarAuditoria(): Promise<RegistroAuditoriaConfig[]>;
}

const emAmbienteDeTeste = import.meta.env.MODE === 'test';
const usarMock = emAmbienteDeTeste || import.meta.env.VITE_USE_MOCK_API === 'true';

export const httpAuthApi: AuthGateway = {
  modoAutenticacaoAtivo: !usarMock,

  async autenticar(usuario: string, senha: string): Promise<IdentidadeUsuario> {
    const cabecalho = codificarBasicAuth(usuario.trim(), senha);
    const res = await fetch(`${API_ROOT}/auth/me`, {
      headers: {
        Authorization: cabecalho,
        Accept: 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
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
      headers: {
        Authorization: cabecalho,
        Accept: 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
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
    const cabecalho = obterCabecalhoAuth();
    const res = await fetch(
      `${API_ROOT}/auditoria`,
      cabecalho
        ? { headers: { Authorization: cabecalho, Accept: 'application/json' } }
        : { headers: { Accept: 'application/json' } }
    );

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
      throw new Error(`Falha ao consultar auditoria (HTTP ${res.status}).`);
    }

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
};

export const authGateway: AuthGateway = httpAuthApi;
