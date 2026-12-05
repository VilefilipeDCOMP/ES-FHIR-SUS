import { afterEach, describe, expect, it, vi } from 'vitest';
import backendConfigPadraoRaw from '../../../fhirsus/src/main/resources/mapeamento-mvp-sintetico.json?raw';
import backendConfigValidaRaw from '../../../fhirsus/src/test/resources/fixtures/config-valida.json?raw';
import backendConfigInvalidaSemanticaRaw from '../../../fhirsus/src/test/resources/fixtures/config-invalida-semantica.json?raw';
import backendConfigInvalidaTipoRaw from '../../../fhirsus/src/test/resources/fixtures/config-invalida-tipo-desconhecido.json?raw';
import { FHIR_CATALOG } from '../data/fhirCatalog';
import {
  CONFIG_INICIAL_SINTETICA,
  EXEMPLOS_SINTETICOS,
} from '../data/syntheticExamples';
import { httpMappingApi } from '../services/httpMappingApi';
import { SemConfigAtivaError } from '../services/mappingGateway';
import { MAPEAMENTO_BASICO_TESTE } from '../test/mapeamentoBasico';
import { RECURSOS_OFICIAIS_FHIR } from '../types/domain';
import { validarConfiguracaoDesconhecida } from '../utils/configSchema';
import { serializarConfigParaContrato } from '../utils/mappingValidation';

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('Contrato Frontend <-> Backend (ConfigController e fixtures reais)', () => {
  it('mantém paridade entre CONFIG_INICIAL_SINTETICA e a fixture oficial do backend', () => {
    const backendPadrao = JSON.parse(backendConfigPadraoRaw) as unknown;
    const validacaoBackend = validarConfiguracaoDesconhecida(backendPadrao, FHIR_CATALOG);

    expect(validacaoBackend.ok).toBe(true);
    expect(validacaoBackend.erros).toHaveLength(0);
    expect(serializarConfigParaContrato(CONFIG_INICIAL_SINTETICA)).toEqual(backendPadrao);
    expect(CONFIG_INICIAL_SINTETICA.mapeamentos.map(({ recurso }) => recurso)).toEqual(RECURSOS_OFICIAIS_FHIR);
    for (const { toFHIR, toLegado } of CONFIG_INICIAL_SINTETICA.mapeamentos) {
      expect(toFHIR.length).toBeGreaterThan(0);
      expect(toLegado.length).toBeGreaterThan(0);
    }

    const backendValida = JSON.parse(backendConfigValidaRaw) as unknown;
    const validacaoFixture = validarConfiguracaoDesconhecida(backendValida, FHIR_CATALOG);
    expect(validacaoFixture.ok).toBe(true);
    expect(validacaoFixture.avisos).toContainEqual(expect.objectContaining({
      campoDestino: 'active',
      motivo: expect.stringContaining('exige tipo boolean'),
      severidade: 'AVISO',
    }));
  });

  it('rejeita as mesmas configurações inválidas do backend (semântica e tipo desconhecido)', () => {
    const invalidaSemantica = JSON.parse(backendConfigInvalidaSemanticaRaw) as unknown;
    const resSemantica = validarConfiguracaoDesconhecida(invalidaSemantica, FHIR_CATALOG);
    expect(resSemantica.ok).toBe(false);
    expect(resSemantica.erros.length).toBeGreaterThan(0);

    const invalidaTipo = JSON.parse(backendConfigInvalidaTipoRaw) as unknown;
    const resTipo = validarConfiguracaoDesconhecida(invalidaTipo, FHIR_CATALOG);
    expect(resTipo.ok).toBe(false);
    expect(resTipo.erros.some((e) => e.local.endsWith('.tipoConversao'))).toBe(true);
  });

  it('consome os formatos exatos de GET /api/config/ativa (200 e 404 SEM_CONFIG_ATIVA)', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          versao: 3,
          conteudo: backendConfigPadraoRaw,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const ativa = await httpMappingApi.buscarConfiguracaoAtiva();
    expect(ativa).toEqual(serializarConfigParaContrato(CONFIG_INICIAL_SINTETICA));

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          erro: 'SEM_CONFIG_ATIVA',
          mensagem: 'Nenhuma configuração ativa',
        }),
        { status: 404, headers: { 'Content-Type': 'application/json' } }
      )
    );

    await expect(httpMappingApi.buscarConfiguracaoAtiva()).rejects.toBeInstanceOf(
      SemConfigAtivaError
    );
  });

  it('aceita POST /api/config (201 Created) e propaga erros 400/500 sem mascarar falha', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          versao: 2,
          ativa: true,
          validada: true,
          criadoEm: '2026-11-28T13:00:00',
          criadoPor: 'sistema-demo',
        }),
        { status: 201, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const salvo = await httpMappingApi.salvarConfiguracao(CONFIG_INICIAL_SINTETICA);
    expect(salvo.sucesso).toBe(true);
    expect(salvo.mensagemResumo).toContain('versão 2');

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          erro: 'CONFIG_SINTAXE',
          mensagem: 'Erro de JSON: Unexpected character',
        }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const erroSintaxe = await httpMappingApi.validarConfiguracao(CONFIG_INICIAL_SINTETICA);
    expect(erroSintaxe.sucesso).toBe(false);
    expect(erroSintaxe.erros[0]!.local).toBe('CONFIG_SINTAXE');

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          erro: 'ERRO_INTERNO',
          mensagem: 'Operação não concluída; nada foi salvo',
        }),
        { status: 500, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const erroInterno = await httpMappingApi.testarConversao({
      config: CONFIG_INICIAL_SINTETICA,
      recurso: 'ServiceRequest',
      sentido: 'FHIR_PARA_LEGADO',
      exemploJson: EXEMPLOS_SINTETICOS.ServiceRequest.fhir,
    });
    expect(erroInterno.sucesso).toBe(false);
    expect(erroInterno.erros[0]!.local).toBe('ERRO_INTERNO');
    expect(erroInterno.erros[0]!.motivo).toBe('Operação não concluída; nada foi salvo');
  });

  it('sinaliza aviso explícito quando /api/config/testar responde 404 e cai no simulador local', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response('Not Found', { status: 404 })
    );

    const previa = await httpMappingApi.testarConversao({
      config: MAPEAMENTO_BASICO_TESTE,
      recurso: 'ServiceRequest',
      sentido: 'FHIR_PARA_LEGADO',
      exemploJson: EXEMPLOS_SINTETICOS.ServiceRequest.fhir,
    });

    expect(previa.sucesso).toBe(true);
    expect(previa.origem).toBe('PREVIA_LOCAL');
    expect(previa.payloadSaida).toEqual({
      numeroPedido: 'PED-001',
      codigoExame: 'LAB-042',
      origem: 'CLINICA_DEMO',
    });
    expect(
      previa.avisos.some(
        (a) => a.severidade === 'AVISO' && a.local === 'Modo Mock Local'
      )
    ).toBe(true);
    expect(
      previa.avisos.some(
        (a) =>
          a.severidade === 'AVISO' &&
          a.local === 'Prévia de Conversão Local' &&
          a.motivo.includes('404')
      )
    ).toBe(true);
    expect(previa.avisos).toHaveLength(2);
  });

  it('identifica origem MOTOR quando /api/config/testar responde 200 e expõe erro legível em falha 500', async () => {
    const saidaMotor = EXEMPLOS_SINTETICOS.ServiceRequest.legado;
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          valido: true,
          erros: [],
          resultado: saidaMotor,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const real = await httpMappingApi.testarConversao({
      config: CONFIG_INICIAL_SINTETICA,
      recurso: 'ServiceRequest',
      sentido: 'FHIR_PARA_LEGADO',
      exemploJson: EXEMPLOS_SINTETICOS.ServiceRequest.fhir,
    });

    expect(real.sucesso).toBe(true);
    expect(real.origem).toBe('MOTOR');
    expect(real.payloadSaida).toEqual(saidaMotor);

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          erro: 'FALHA_MOTOR',
          mensagem: 'Motor indisponível ao processar o rascunho.',
        }),
        { status: 500, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const falha = await httpMappingApi.testarConversao({
      config: CONFIG_INICIAL_SINTETICA,
      recurso: 'ServiceRequest',
      sentido: 'FHIR_PARA_LEGADO',
      exemploJson: EXEMPLOS_SINTETICOS.ServiceRequest.fhir,
    });

    expect(falha.sucesso).toBe(false);
    expect(falha.erros[0]).toMatchObject({
      local: 'FALHA_MOTOR',
      motivo: 'Motor indisponível ao processar o rascunho.',
    });
  });

  it('diferencia CONFIG_INVALIDA de FALHA_CONVERSAO em /testar, mapeia caminho para a regra e não cai em prévia quando 404 traz erro estruturado', async () => {
    const configMvp = CONFIG_INICIAL_SINTETICA;

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          erro: 'CONFIG_INVALIDA',
          mensagem: 'Configuração inválida',
          detalhes: [
            {
              caminho: 'mapeamentos[0].toLegado[0].parametroConversao',
              mensagem: 'Sintaxe JSONata inválida',
            },
          ],
        }),
        { status: 422, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const erroRascunho = await httpMappingApi.testarConversao({
      config: configMvp,
      recurso: 'ServiceRequest',
      sentido: 'FHIR_PARA_LEGADO',
      exemploJson: EXEMPLOS_SINTETICOS.ServiceRequest.fhir,
    });
    expect(erroRascunho.sucesso).toBe(false);
    expect(erroRascunho.mensagemResumo).toBe(
      'Teste rejeitado: a configuração de rascunho possui inconsistências.'
    );

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          erro: 'FALHA_CONVERSAO',
          codigo: 'CODIGO_SEM_EQUIVALENCIA',
          caminho: '$.code[0].coding[0].code',
          mensagem: 'Código sem equivalência no domínio.',
          detalhes: [
            {
              caminho: '$.code[0].coding[0].code',
              codigo: 'CODIGO_SEM_EQUIVALENCIA',
              mensagem: 'CODIGO_SEM_EQUIVALENCIA: Código sem equivalência no domínio.',
            },
          ],
        }),
        { status: 422, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const erroConversao = await httpMappingApi.testarConversao({
      config: configMvp,
      recurso: 'PractitionerRole',
      sentido: 'FHIR_PARA_LEGADO',
      exemploJson: EXEMPLOS_SINTETICOS.PractitionerRole.fhir,
    });
    expect(erroConversao.sucesso).toBe(false);
    expect(erroConversao.mensagemResumo).toBe(
      'A conversão do exemplo retornou falhas no motor.'
    );
    expect(erroConversao.erros[0]?.alvo).toMatchObject({
      recurso: 'PractitionerRole',
      sentido: 'FHIR_PARA_LEGADO',
      caminhoDestino: 'vinculo.funcao',
      nomeDominio: 'funcoes_profissionais',
    });

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          erro: 'RECURSO_NAO_ENCONTRADO',
          mensagem: 'Recurso ausente.',
        }),
        { status: 404, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const erro404Estruturado = await httpMappingApi.testarConversao({
      config: configMvp,
      recurso: 'ServiceRequest',
      sentido: 'FHIR_PARA_LEGADO',
      exemploJson: EXEMPLOS_SINTETICOS.ServiceRequest.fhir,
    });
    expect(erro404Estruturado.sucesso).toBe(false);
    expect(erro404Estruturado.origem).toBeUndefined();
  });
});
