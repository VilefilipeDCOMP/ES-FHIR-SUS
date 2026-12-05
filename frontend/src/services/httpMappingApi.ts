import { CONFIG_INICIAL_SINTETICA } from '../data/syntheticExamples';
import type { MapeamentoConfig, RecursoFhir, SentidoTipo } from '../types/domain';
import type { ErroValidacao, ResumoVersaoConfig } from '../types/ui';
import {
  interpretarLocalErro,
  serializarConfigParaContrato,
} from '../utils/mappingValidation';
import {
  AcessoNegadoError,
  extrairErrosOperationOutcome,
  extrairMensagemErroAuth,
  NaoAutenticadoError,
  notificarSessaoInvalida,
  obterCabecalhoAuth,
  obterTokenCsrf,
} from './authApi';
import { SemConfigAtivaError, type MappingGateway } from './mappingGateway';
import { criarMockMappingApi } from './mockMappingApi';

/**
 * cliente HTTP alinhado ao ConfigController.java (/api/config, /api/config/ativa, /api/config/validar)
 * e às regras do guia CT-04:
 * - trata 404 SEM_CONFIG_ATIVA como ausência de configuração (distinto de falha de consulta/rede)
 * - trata 204 No Content no salvamento como sucesso sem chamar response.json()
 * - extrai detalhes estruturados [{ caminho, mensagem }] do ConfigInvalidaException (HTTP 422)
 */
const API_BASE = import.meta.env.VITE_API_BASE_URL ?? '/api/config';

function ehObjetoPlano(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

export async function safeParseJson<T>(res: Response): Promise<T | null> {
  if (res.status === 204) return null;
  const raw = await res.text();
  if (!raw.trim()) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function montarHeaders(comJson = false, comCsrf = comJson): Record<string, string> {
  const auth = obterCabecalhoAuth();
  const csrf = comCsrf ? obterTokenCsrf() : null;
  const headers: Record<string, string> = {
    'X-Requested-With': 'XMLHttpRequest',
  };
  if (comJson) headers['Content-Type'] = 'application/json';
  if (auth) headers.Authorization = auth;
  if (csrf) headers['X-XSRF-TOKEN'] = csrf;
  return headers;
}

function extrairErrosDoCorpo(
  body: Record<string, unknown> | null,
  status: number,
  configContexto?: MapeamentoConfig,
  contextoTeste?: { recurso: RecursoFhir; sentido: SentidoTipo }
): ErroValidacao[] {
  const errosOutcome = extrairErrosOperationOutcome(body, status);
  if (errosOutcome) {
    if (status === 401 && obterCabecalhoAuth()) {
      notificarSessaoInvalida(errosOutcome[0]!.motivo);
    }
    return errosOutcome.map((e) => ({
      ...e,
      alvo:
        e.alvo ??
        (configContexto && e.local
          ? interpretarLocalErro(e.local, configContexto, contextoTeste)
          : undefined),
    }));
  }

  if (status === 401 && obterCabecalhoAuth()) {
    notificarSessaoInvalida(extrairMensagemErroAuth(body, 401));
  }
  if (body && Array.isArray(body.detalhes) && body.detalhes.length > 0) {
    return (body.detalhes as Array<Record<string, unknown>>).map((item) => {
      const local = typeof item.caminho === 'string' ? item.caminho : `API (HTTP ${status})`;
      const motivo =
        typeof item.mensagem === 'string'
          ? item.mensagem
          : 'Erro de validação apontado pelo servidor.';
      return {
        local,
        motivo,
        severidade: 'ERRO',
        alvo: configContexto
          ? interpretarLocalErro(local, configContexto, contextoTeste)
          : undefined,
      };
    });
  }

  if (body && Array.isArray(body.erros) && body.erros.length > 0) {
    return (body.erros as ErroValidacao[]).map((e) => ({
      ...e,
      alvo:
        e.alvo ??
        (configContexto && e.local
          ? interpretarLocalErro(e.local, configContexto, contextoTeste)
          : undefined),
    }));
  }

  const msg =
    typeof body?.mensagem === 'string'
      ? body.mensagem
      : typeof body?.message === 'string'
      ? body.message
      : 'Erro retornado pelo servidor ao processar a operação.';

  return [
    {
      local: typeof body?.erro === 'string' ? body.erro : `API (HTTP ${status})`,
      motivo: msg,
      severidade: 'ERRO',
    },
  ];
}

async function extrairErrosHttp(
  res: Response,
  configContexto?: MapeamentoConfig,
  contextoTeste?: { recurso: RecursoFhir; sentido: SentidoTipo }
): Promise<ErroValidacao[]> {
  const body = await safeParseJson<Record<string, unknown>>(res);
  return extrairErrosDoCorpo(body, res.status, configContexto, contextoTeste);
}

function resumirFalhaTeste(codigoErro?: string): string {
  if (codigoErro === 'CONFIG_INVALIDA' || codigoErro === 'CONFIG_SINTAXE') {
    return 'Teste rejeitado: a configuração de rascunho possui inconsistências.';
  }
  if (codigoErro === 'REQUISICAO_INVALIDA') {
    return 'Requisição de teste inválida.';
  }
  if (codigoErro === 'FALHA_CONVERSAO') {
    return 'A conversão do exemplo retornou falhas no motor.';
  }
  return 'Falha ao executar teste de conversão no motor.';
}

function extrairConfigDeCorpo(body: unknown): MapeamentoConfig | null {
  if (!ehObjetoPlano(body)) return null;
  if (typeof body.conteudo === 'string') {
    try {
      const parsed = JSON.parse(body.conteudo) as unknown;
      if (ehObjetoPlano(parsed) && Array.isArray(parsed.mapeamentos)) {
        return {
          mapeamentos: parsed.mapeamentos as MapeamentoConfig['mapeamentos'],
          dominios: Array.isArray(parsed.dominios)
            ? (parsed.dominios as MapeamentoConfig['dominios'])
            : [],
        };
      }
    } catch {
      return null;
    }
  }
  if (Array.isArray(body.mapeamentos)) {
    return {
      mapeamentos: body.mapeamentos as MapeamentoConfig['mapeamentos'],
      dominios: Array.isArray(body.dominios)
        ? (body.dominios as MapeamentoConfig['dominios'])
        : [],
    };
  }
  return null;
}

export const httpMappingApi: MappingGateway = {
  modoMock: false,

  async buscarConfiguracaoAtiva(): Promise<MapeamentoConfig> {
    const res = await fetch(`${API_BASE}/ativa`, {
      headers: montarHeaders(false),
    });
    if (res.status === 401) {
      const body = await safeParseJson<unknown>(res);
      const msg = extrairMensagemErroAuth(body, 401);
      if (obterCabecalhoAuth()) notificarSessaoInvalida(msg);
      throw new NaoAutenticadoError(msg);
    }
    if (res.status === 403) {
      const body = await safeParseJson<unknown>(res);
      throw new AcessoNegadoError(extrairMensagemErroAuth(body, 403));
    }
    if (res.status === 404) {
      const body = await safeParseJson<Record<string, unknown>>(res);
      const msg =
        typeof body?.mensagem === 'string'
          ? body.mensagem
          : 'Nenhuma configuração ativa cadastrada no servidor.';
      throw new SemConfigAtivaError(msg);
    }
    if (!res.ok) {
      throw new Error(`Falha ao buscar configuração ativa (HTTP ${res.status}).`);
    }
    const body = await safeParseJson<unknown>(res);
    const config = extrairConfigDeCorpo(body);
    if (!config) {
      throw new Error('Servidor retornou resposta vazia ou fora do contrato ao carregar configuração.');
    }
    return config;
  },

  async validarConfiguracao(config) {
    const payload = serializarConfigParaContrato(config);
    const res = await fetch(`${API_BASE}/validar`, {
      method: 'POST',
      headers: montarHeaders(true),
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      return {
        acao: 'VALIDAR',
        sucesso: false,
        timestamp: new Date().toISOString(),
        mensagemResumo: 'Configuração rejeitada pelo validador do servidor.',
        erros: await extrairErrosHttp(res, config),
        avisos: [],
      };
    }

    const body = await safeParseJson<Record<string, unknown>>(res);
    const validaExplicita =
      ehObjetoPlano(body) &&
      (body.valida === true ||
        (typeof body.valido === 'boolean' && Array.isArray(body.erros)));

    if (!validaExplicita) {
      return {
        acao: 'VALIDAR',
        sucesso: false,
        timestamp: new Date().toISOString(),
        mensagemResumo: 'Resposta do servidor fora do contrato esperado em /validar.',
        erros: [
          {
            local: 'Contrato HTTP (/validar)',
            motivo: 'Esperado JSON explícito com { valida: true } ou { valido: boolean, erros: [] }.',
            severidade: 'ERRO',
          },
        ],
        avisos: [],
      };
    }

    const erros = Array.isArray(body.erros) ? (body.erros as ErroValidacao[]) : [];
    const avisos = Array.isArray(body.avisos) ? (body.avisos as ErroValidacao[]) : [];
    const sucesso = (body.valida === true || body.valido === true) && erros.length === 0;

    return {
      acao: 'VALIDAR',
      sucesso,
      timestamp: new Date().toISOString(),
      mensagemResumo: sucesso
        ? 'Configuração validada com sucesso pelo servidor.'
        : 'O validador do servidor apontou inconsistências.',
      erros,
      avisos,
    };
  },

  async testarConversao(params) {
    const res = await fetch(`${API_BASE}/testar`, {
      method: 'POST',
      headers: montarHeaders(true),
      body: JSON.stringify({
        ...params,
        config: serializarConfigParaContrato(params.config),
      }),
    });

    if (res.status === 404) {
      const corpo404 = await safeParseJson<Record<string, unknown>>(res);
      if (!ehObjetoPlano(corpo404) || typeof corpo404.erro !== 'string') {
        // Fallback de prévia local quando o backend não expõe endpoint /api/config/testar
        const sim = await criarMockMappingApi(CONFIG_INICIAL_SINTETICA).testarConversao(
          params
        );
        return {
          ...sim,
          avisos: [
            ...(Array.isArray(sim.avisos) ? sim.avisos : []),
            {
              local: 'Prévia de Conversão Local',
              motivo:
                'O servidor de configuração não expõe /api/config/testar (HTTP 404). A prévia foi simulada localmente com as regras do MotorConversao.',
              severidade: 'AVISO',
            },
          ],
        };
      }

      return {
        acao: 'TESTAR',
        sucesso: false,
        timestamp: new Date().toISOString(),
        mensagemResumo: resumirFalhaTeste(corpo404.erro),
        erros: extrairErrosDoCorpo(corpo404, res.status, params.config, {
          recurso: params.recurso,
          sentido: params.sentido,
        }),
        avisos: [],
      };
    }

    if (!res.ok) {
      const corpoErro = await safeParseJson<Record<string, unknown>>(res);
      const codigoErro =
        ehObjetoPlano(corpoErro) && typeof corpoErro.erro === 'string'
          ? corpoErro.erro
          : undefined;
      return {
        acao: 'TESTAR',
        sucesso: false,
        timestamp: new Date().toISOString(),
        mensagemResumo: resumirFalhaTeste(codigoErro),
        erros: extrairErrosDoCorpo(corpoErro, res.status, params.config, {
          recurso: params.recurso,
          sentido: params.sentido,
        }),
        avisos: [],
      };
    }

    const body = await safeParseJson<Record<string, unknown>>(res);
    const contratoOk =
      ehObjetoPlano(body) &&
      typeof body.valido === 'boolean' &&
      Array.isArray(body.erros) &&
      (!body.valido || ehObjetoPlano(body.resultado));

    if (!contratoOk) {
      return {
        acao: 'TESTAR',
        sucesso: false,
        timestamp: new Date().toISOString(),
        mensagemResumo: 'Resposta do servidor fora do contrato esperado em /testar.',
        erros: [
          {
            local: 'Contrato HTTP (/testar)',
            motivo: 'Resposta de sucesso exige { valido: true, erros: [], resultado: { ... } }.',
            severidade: 'ERRO',
          },
        ],
        avisos: [],
      };
    }

    const erros = body.erros as ErroValidacao[];
    const avisos = Array.isArray(body.avisos) ? (body.avisos as ErroValidacao[]) : [];
    const sucesso = body.valido === true && erros.length === 0;

    return {
      acao: 'TESTAR',
      sucesso,
      timestamp: new Date().toISOString(),
      mensagemResumo: sucesso
        ? 'Teste de conversão concluído com sucesso pelo motor.'
        : 'Teste retornou erros de conversão.',
      erros,
      avisos,
      payloadSaida: ehObjetoPlano(body.resultado) ? body.resultado : undefined,
      origem: 'MOTOR',
    };
  },

  async salvarConfiguracao(config) {
    const payload = serializarConfigParaContrato(config);
    const res = await fetch(API_BASE, {
      method: 'POST',
      headers: montarHeaders(true),
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      return {
        acao: 'SALVAR',
        sucesso: false,
        timestamp: new Date().toISOString(),
        mensagemResumo:
          'Falha ao persistir configuração. A configuração anterior permanece ativa.',
        erros: await extrairErrosHttp(res, config),
        avisos: [],
      };
    }

    // Cenário 7 (Seção 6 e 7): 204 No Content é tratado como sucesso sem tentar ler JSON
    if (res.status === 204) {
      return {
        acao: 'SALVAR',
        sucesso: true,
        timestamp: new Date().toISOString(),
        mensagemResumo: 'Configuração salva e ativada no servidor (HTTP 204).',
        erros: [],
        avisos: [],
        configConfirmada: payload,
      };
    }

    const body = await safeParseJson<Record<string, unknown>>(res);
    const configRetornada = extrairConfigDeCorpo(body);
    const erros =
      ehObjetoPlano(body) && Array.isArray(body.erros)
        ? (body.erros as ErroValidacao[])
        : [];
    const confirmacaoExplicita =
      ehObjetoPlano(body) &&
      (body.sucesso === true ||
        body.valido === true ||
        body.valida === true ||
        body.ativa === true ||
        configRetornada !== null) &&
      erros.length === 0;

    if (!confirmacaoExplicita) {
      return {
        acao: 'SALVAR',
        sucesso: false,
        timestamp: new Date().toISOString(),
        mensagemResumo:
          'Servidor não confirmou explicitamente a persistência. A versão anterior permanece ativa.',
        erros:
          erros.length > 0
            ? erros
            : [
                {
                  local: 'Contrato HTTP (/api/config)',
                  motivo: 'Resposta 2xx sem confirmação explícita da versão ativa.',
                  severidade: 'ERRO',
                },
              ],
        avisos: [],
      };
    }

    const versaoInfo =
      typeof body?.versao === 'number' ? ` (versão ${body.versao})` : '';

    return {
      acao: 'SALVAR',
      sucesso: true,
      timestamp: new Date().toISOString(),
      mensagemResumo: `Configuração salva e ativada no servidor${versaoInfo}.`,
      erros: [],
      avisos: Array.isArray(body?.avisos) ? (body.avisos as ErroValidacao[]) : [],
      configConfirmada: configRetornada ?? payload,
    };
  },

  async reativarVersao(versao) {
    if (!Number.isInteger(versao) || versao < 1 || versao > 2147483647) {
      return {
        acao: 'REATIVAR',
        sucesso: false,
        timestamp: new Date().toISOString(),
        mensagemResumo: 'Número de versão inválido para reativação.',
        erros: [
          {
            local: 'Versão solicitada',
            motivo: 'Informe um número de versão inteiro positivo válido.',
            severidade: 'ERRO',
          },
        ],
        avisos: [],
      };
    }

    const res = await fetch(`${API_BASE}/versoes/${versao}/reativar`, {
      method: 'POST',
      headers: montarHeaders(false, true),
    });

    if (!res.ok) {
      const body = await safeParseJson<Record<string, unknown>>(res);
      const erros = extrairErrosDoCorpo(body, res.status);
      const codigoErro =
        ehObjetoPlano(body) && typeof body.erro === 'string' ? body.erro : undefined;

      let mensagemResumo = `Falha ao reativar a versão ${versao}. A configuração ativa anterior permanece em uso.`;
      if (res.status === 401) {
        mensagemResumo = 'Sessão inválida ou expirada ao tentar reativar a versão.';
      } else if (res.status === 403) {
        mensagemResumo = 'Acesso negado ao tentar reativar a versão.';
      } else if (res.status === 404 || codigoErro === 'VERSAO_NAO_ENCONTRADA') {
        mensagemResumo = `Versão ${versao} não encontrada.`;
      } else if (codigoErro === 'CONFIG_INVALIDA' || codigoErro === 'CONFIG_SINTAXE') {
        mensagemResumo = `A versão ${versao} possui inconsistências e não pode ser reativada.`;
      }

      return {
        acao: 'REATIVAR',
        sucesso: false,
        timestamp: new Date().toISOString(),
        mensagemResumo,
        erros,
        avisos: [],
      };
    }

    const body = await safeParseJson<Record<string, unknown>>(res);
    const versaoConfirmada =
      ehObjetoPlano(body) &&
      typeof body.versao === 'number' &&
      Number.isInteger(body.versao) &&
      body.ativa === true;

    if (!versaoConfirmada) {
      return {
        acao: 'REATIVAR',
        sucesso: false,
        timestamp: new Date().toISOString(),
        mensagemResumo: 'Servidor não confirmou explicitamente a reativação da versão.',
        erros: [
          {
            local: `Contrato HTTP (/api/config/versoes/${versao}/reativar)`,
            motivo: 'Resposta 2xx sem confirmação explícita da versão reativada ({ versao, ativa: true }).',
            severidade: 'ERRO',
          },
        ],
        avisos: [],
      };
    }

    const versaoReativada: ResumoVersaoConfig = {
      versao: body.versao as number,
      ativa: true,
      validada: body.validada === true,
      criadoEm: typeof body.criadoEm === 'string' ? body.criadoEm : '',
      criadoPor: typeof body.criadoPor === 'string' ? body.criadoPor : '',
    };

    return {
      acao: 'REATIVAR',
      sucesso: true,
      timestamp: new Date().toISOString(),
      mensagemResumo: `Versão ${versaoReativada.versao} reativada no servidor.`,
      erros: [],
      avisos: [],
      versaoReativada,
    };
  },
};
