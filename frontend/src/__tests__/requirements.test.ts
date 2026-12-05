import { afterEach, describe, expect, it, vi } from 'vitest';
import { FHIR_CATALOG } from '../data/fhirCatalog';
import { OBSERVATION_FHIR_GUIA, OBSERVATION_LEGADO_GUIA } from '../data/mappingGuideObservation';
import { CONFIG_INICIAL_SINTETICA, EXEMPLOS_SINTETICOS } from '../data/syntheticExamples';
import { httpMappingApi } from '../services/httpMappingApi';
import { criarMockMappingApi } from '../services/mockMappingApi';
import { MAPEAMENTO_BASICO_TESTE } from '../test/mapeamentoBasico';
import type { MapeamentoConfig } from '../types/domain';
import { validarConfiguracaoDesconhecida } from '../utils/configSchema';
import {
  extrairCamposSimples,
  importarArquivoConfig,
  MAX_JSON_BYTES,
  validarEProcessarJsonTexto,
} from '../utils/jsonIngest';
import {
  analisarCaminhoDestino,
  analisarCaminhoOrigem,
  avaliarPendenciasRecurso,
  caminhoFhirAtendeRequisito,
  coletarErrosSaidaFhirConfig,
  criarTabelaInversa,
  detectarChavesDuplicadas,
  diagnosticarAderenciaRegraFhirR4,
  listarReferenciasDominio,
  renomearDominioNaConfig,
  serializarRegraParaContrato,
  validarDestinosDoSentido,
} from '../utils/mappingValidation';

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('1. Validação estrutural e semântica (ConfigValidator / CT-03 — RF011/RF012/RF013)', () => {
  it('rejeita payloads malformados, tipos desconhecidos e conflitos de destino', () => {
    const casos: Array<{ nome: string; payload: unknown }> = [
      {
        nome: 'recurso inexistente ("Invented")',
        payload: {
          mapeamentos: [
            {
              recurso: 'Invented',
              toLegado: [],
              toFHIR: [],
            },
          ],
          dominios: [],
        },
      },
      {
        nome: 'recurso duplicado no mesmo arquivo',
        payload: {
          mapeamentos: [
            {
              recurso: 'Patient',
              toLegado: [],
              toFHIR: [
                {
                  caminhoOrigem: '$.paciente.nome',
                  caminhoDestino: 'name[0].text',
                  tipoConversao: 'DIRETA',
                  parametroConversao: null,
                  obrigatorio: true,
                },
              ],
            },
            {
              recurso: 'Patient',
              toLegado: [],
              toFHIR: [
                {
                  caminhoOrigem: '$.paciente.sexo',
                  caminhoDestino: 'gender',
                  tipoConversao: 'DIRETA',
                  parametroConversao: null,
                  obrigatorio: false,
                },
              ],
            },
          ],
          dominios: [],
        },
      },
      {
        nome: 'toLegado e toFHIR ambos vazios no recurso',
        payload: {
          mapeamentos: [
            {
              recurso: 'Patient',
              toLegado: [],
              toFHIR: [],
            },
          ],
          dominios: [],
        },
      },
      {
        nome: 'tipoConversao desconhecido',
        payload: {
          mapeamentos: [
            {
              recurso: 'Patient',
              toLegado: [],
              toFHIR: [
                {
                  caminhoOrigem: '$.dataNasc',
                  caminhoDestino: 'birthDate',
                  tipoConversao: 'FUNCAO',
                  parametroConversao: 'yyyy-MM-dd',
                  obrigatorio: true,
                },
              ],
            },
          ],
          dominios: [],
        },
      },
      {
        nome: 'DIRETA com parametroConversao preenchido e origem sem $',
        payload: {
          mapeamentos: [
            {
              recurso: 'Patient',
              toLegado: [],
              toFHIR: [
                {
                  caminhoOrigem: 'paciente.nome',
                  caminhoDestino: 'name[0].text',
                  tipoConversao: 'DIRETA',
                  parametroConversao: 'nao_deveria',
                  obrigatorio: true,
                },
              ],
            },
          ],
          dominios: [],
        },
      },
      {
        nome: 'item null em mapeamentos',
        payload: { mapeamentos: [null], dominios: [] },
      },
    ];

    for (const caso of casos) {
      const res = validarConfiguracaoDesconhecida(caso.payload, FHIR_CATALOG);
      expect(res.ok, `Deveria rejeitar: ${caso.nome}`).toBe(false);
      expect(res.erros.length).toBeGreaterThan(0);
      expect(res.erros[0]!.local).toBeTruthy();
      expect(res.erros[0]!.motivo).toBeTruthy();
    }
  });

  it('detecta conflitos de destino (dados vs dados.codigo e dados.codigo vs dados[0]) e lacunas em arrays', () => {
    const conflitoEscalarObjeto = validarDestinosDoSentido(['dados', 'dados.codigo']);
    expect(conflitoEscalarObjeto.size).toBeGreaterThan(0);

    const conflitoObjetoArray = validarDestinosDoSentido(['dados.codigo', 'dados[0]']);
    expect(conflitoObjetoArray.size).toBeGreaterThan(0);

    const lacunaArray = validarDestinosDoSentido(['code.coding[1].code']);
    expect(lacunaArray.get(-1)).toContain('lacuna no array de destino');

    const compartilhadoValido = validarDestinosDoSentido([
      'code.coding[0].system',
      'code.coding[0].code',
    ]);
    expect(compartilhadoValido.size).toBe(0);
  });
});

describe('2. Obrigatoriedades FHIR R4 e serialização de tipos (Cenários 2 e 3)', () => {
  it('valida os oito recursos da fixture do MVP e preserva regras avançadas e condições', () => {
    const original = structuredClone(CONFIG_INICIAL_SINTETICA);
    const validacao = validarConfiguracaoDesconhecida(original, FHIR_CATALOG);
    expect(validacao.ok).toBe(true);
    expect(validacao.avisos).toEqual([]);
    expect(validacao.config).toEqual(original);
    expect(validacao.config?.mapeamentos).toHaveLength(8);
    expect(coletarErrosSaidaFhirConfig(original, FHIR_CATALOG, 'ServiceRequest')).toEqual([]);
    for (const { recurso } of original.mapeamentos) {
      const resumo = avaliarPendenciasRecurso(original, recurso, 'LEGADO_PARA_FHIR');
      expect(resumo.total).toBeGreaterThan(0);
      expect(resumo.pendentes, recurso).toEqual([]);
    }
  });

  it('exige destinos explícitos e normaliza índices de lista', () => {
    const pacienteDoPedido = FHIR_CATALOG.ServiceRequest.requisitos.find(({ rotulo }) => rotulo === 'Paciente')!;
    expect(caminhoFhirAtendeRequisito('subject.reference', pacienteDoPedido)).toBe(true);
    expect(caminhoFhirAtendeRequisito('subject', pacienteDoPedido)).toBe(true);
    expect(caminhoFhirAtendeRequisito('subject.reference.extra', pacienteDoPedido)).toBe(false);
    expect(caminhoFhirAtendeRequisito('subject.reference[0]', pacienteDoPedido)).toBe(false);
    expect(caminhoFhirAtendeRequisito('subjectText.reference', pacienteDoPedido)).toBe(false);
    expect(caminhoFhirAtendeRequisito('subject[*].reference', pacienteDoPedido)).toBe(false);

    const codigo = FHIR_CATALOG.Observation.requisitos.find(({ caminhosAceitos }) =>
      caminhosAceitos.includes('code.coding[0].code')
    )!;
    expect(caminhoFhirAtendeRequisito('code.coding[1].code', codigo)).toBe(true);
    expect(caminhoFhirAtendeRequisito('code.coding[0].system', codigo)).toBe(false);
    expect(caminhoFhirAtendeRequisito('code', codigo)).toBe(true);
  });

  it.each(['Patient', 'Practitioner'] as const)('aceita sobrenome ou nome próprio de %s como destino obrigatório', (recurso) => {
    for (const caminhoDestino of ['name[0].family', 'name[0].given[0]']) {
      const config = structuredClone(CONFIG_INICIAL_SINTETICA);
      const regra = config.mapeamentos.find((map) => map.recurso === recurso)?.toFHIR
        .find((item) => item.caminhoDestino === 'name[0].text');
      expect(regra).toBeDefined();
      regra!.caminhoDestino = caminhoDestino;
      expect(avaliarPendenciasRecurso(config, recurso, 'LEGADO_PARA_FHIR').pendentes).toEqual([]);
      regra!.obrigatorio = false;
      expect(avaliarPendenciasRecurso(config, recurso, 'LEGADO_PARA_FHIR').pendentes)
        .toEqual([expect.objectContaining({ rotulo: 'Nome completo' })]);
    }
  });

  it.each([
    'valueString', 'valueBoolean', 'valueInteger', 'valueCodeableConcept.text',
    'valueCodeableConcept.coding[0].code', 'valueCodeableConcept.coding[0]',
  ])('aceita %s para o resultado e emite apenas aviso não bloqueante quando combinada com variante opcional', (caminhoDestino) => {
    const config = structuredClone(CONFIG_INICIAL_SINTETICA);
    const observation = config.mapeamentos.find(({ recurso }) => recurso === 'Observation')!;
    observation.toFHIR = observation.toFHIR.filter((regra) => !regra.caminhoDestino.startsWith('valueQuantity.'));
    observation.toFHIR.push({
      caminhoDestino,
      tipoConversao: 'DIRETA',
      caminhoOrigem: '$.resultado',
      parametroConversao: null,
      obrigatorio: true,
    });
    expect(coletarErrosSaidaFhirConfig(config)).toEqual([]);
    observation.toFHIR.push({
      caminhoDestino: 'valueQuantity.value',
      tipoConversao: 'DIRETA',
      caminhoOrigem: '$.valorNumerico',
      parametroConversao: null,
      obrigatorio: false,
    });
    expect(coletarErrosSaidaFhirConfig(config)).toEqual([]);
    const resumo = avaliarPendenciasRecurso(config, 'Observation', 'LEGADO_PARA_FHIR');
    expect(resumo.pendentes).toEqual([]);
    expect(resumo.errosUx).toEqual([]);
    expect(resumo.avisosUx).toEqual([
      expect.objectContaining({
        motivo: expect.stringContaining('Observation.value[x] permite apenas uma variante'),
        severidade: 'AVISO',
      }),
    ]);
  });

  it('não bloqueia valueQuantity.value e valueString mutuamente exclusivos com condição ou expressão JSONata', () => {
    const config = structuredClone(CONFIG_INICIAL_SINTETICA);
    const observation = config.mapeamentos.find(({ recurso }) => recurso === 'Observation')!;
    observation.toFHIR = observation.toFHIR.filter((regra) => !regra.caminhoDestino.startsWith('valueQuantity.'));
    observation.toFHIR.push(
      {
        caminhoDestino: 'valueQuantity.value',
        tipoConversao: 'EXPRESSAO',
        caminhoOrigem: '$.resultadoNumerico',
        parametroConversao: '$exists(resultadoNumerico) ? $number(resultadoNumerico) : null',
        obrigatorio: true,
        condicaoObrigatoriedade: '$exists(resultadoNumerico)',
      },
      {
        caminhoDestino: 'valueString',
        tipoConversao: 'DIRETA',
        caminhoOrigem: '$.resultadoTexto',
        parametroConversao: null,
        obrigatorio: true,
        condicaoObrigatoriedade: '$exists(resultadoTexto)',
      }
    );

    expect(coletarErrosSaidaFhirConfig(config)).toEqual([]);
    const resumo = avaliarPendenciasRecurso(config, 'Observation', 'LEGADO_PARA_FHIR');
    expect(resumo.pendentes).toEqual([]);
    expect(resumo.errosUx).toEqual([]);
    expect(resumo.avisosUx).toEqual([
      expect.objectContaining({
        motivo: expect.stringContaining('Observation.value[x] permite apenas uma variante'),
        severidade: 'AVISO',
      }),
    ]);
  });

  it('bloqueia quando múltiplas variantes Observation.value[x] são sempre populadas simultaneamente', () => {
    const configUnconditional = structuredClone(CONFIG_INICIAL_SINTETICA);
    const obsUnconditional = configUnconditional.mapeamentos.find(({ recurso }) => recurso === 'Observation')!;
    obsUnconditional.toFHIR = obsUnconditional.toFHIR.filter((regra) => !regra.caminhoDestino.startsWith('valueQuantity.'));
    obsUnconditional.toFHIR.push(
      {
        caminhoDestino: 'valueQuantity.value',
        tipoConversao: 'DIRETA',
        caminhoOrigem: '$.valorNumerico',
        parametroConversao: null,
        obrigatorio: true,
      },
      {
        caminhoDestino: 'valueString',
        tipoConversao: 'DIRETA',
        caminhoOrigem: '$.resultadoTexto',
        parametroConversao: null,
        obrigatorio: true,
      }
    );
    expect(coletarErrosSaidaFhirConfig(configUnconditional)).toEqual([
      expect.objectContaining({
        motivo: expect.stringContaining('Observation.value[x] permite apenas uma variante'),
        severidade: 'ERRO',
      }),
    ]);

    const configConstantes = structuredClone(CONFIG_INICIAL_SINTETICA);
    const obsConstantes = configConstantes.mapeamentos.find(({ recurso }) => recurso === 'Observation')!;
    obsConstantes.toFHIR = obsConstantes.toFHIR.filter((regra) => !regra.caminhoDestino.startsWith('valueQuantity.'));
    obsConstantes.toFHIR.push(
      {
        caminhoDestino: 'valueQuantity.unit',
        tipoConversao: 'CONSTANTE',
        parametroConversao: 'mg/dL',
        obrigatorio: false,
      },
      {
        caminhoDestino: 'valueString',
        tipoConversao: 'CONSTANTE',
        parametroConversao: 'positivo',
        obrigatorio: true,
      }
    );
    expect(coletarErrosSaidaFhirConfig(configConstantes)).toEqual([
      expect.objectContaining({
        motivo: expect.stringContaining('Observation.value[x] permite apenas uma variante'),
        severidade: 'ERRO',
      }),
    ]);
  });

  it.each([
    ['ServiceRequest', 'status', 'on-hold'],
    ['ServiceRequest', 'intent', 'order'],
    ['Observation', 'status', 'final'],
    ['DiagnosticReport', 'status', 'appended'],
    ['Specimen', 'status', 'unsatisfactory'],
    ['Patient', 'gender', 'other'],
  ] as const)('valida o ValueSet Required de %s.%s', (recurso, caminhoDestino, codigoValido) => {
    const destino = { recurso, caminhoDestino };
    for (const codigoInvalido of ['B', ` ${codigoValido}`]) {
      expect(diagnosticarAderenciaRegraFhirR4({
        ...destino, tipoConversao: 'CONSTANTE', parametroConversao: codigoInvalido,
      })).toEqual([expect.stringContaining('ValueSet R4')]);
    }
    expect(diagnosticarAderenciaRegraFhirR4({
      ...destino, tipoConversao: 'CONSTANTE', parametroConversao: codigoValido,
    })).toEqual([]);
    expect(diagnosticarAderenciaRegraFhirR4({
      ...destino, tipoConversao: 'DOMINIO', codigosDominio: [codigoValido, 'B'],
    })).toEqual([expect.stringContaining('"B"')]);
  });

  it.each([
    ['Patient', 'active', 'boolean'],
    ['Observation', 'valueBoolean', 'boolean'],
    ['Observation', 'valueQuantity.value', 'decimal'],
    ['Observation', 'valueInteger', 'integer'],
    ['Observation', 'valueCodeableConcept.coding[0]', 'objeto'],
  ] as const)('detecta CONSTANTE textual em %s.%s', (recurso, caminhoDestino, tipo) => {
    expect(diagnosticarAderenciaRegraFhirR4({
      recurso, caminhoDestino, tipoConversao: 'CONSTANTE', parametroConversao: '1',
    })).toEqual([expect.stringContaining(tipo)]);
  });

  it('Observation.code é satisfeito por code.text sem exigir code.coding[0].code', () => {
    const cfg: MapeamentoConfig = {
      mapeamentos: [
        {
          recurso: 'Observation',
          toLegado: [],
          toFHIR: [
            {
              caminhoDestino: 'resourceType',
              tipoConversao: 'CONSTANTE',
              parametroConversao: 'Observation',
              obrigatorio: true,
            },
            {
              caminhoOrigem: '$.resultado',
              caminhoDestino: 'valueQuantity.value',
              tipoConversao: 'EXPRESSAO',
              parametroConversao: '$valor',
              obrigatorio: true,
            },
            {
              caminhoOrigem: '$.situacao',
              caminhoDestino: 'status',
              tipoConversao: 'DIRETA',
              parametroConversao: null,
              obrigatorio: true,
            },
            {
              caminhoOrigem: '$.codigoExame',
              caminhoDestino: 'code.text',
              tipoConversao: 'DIRETA',
              parametroConversao: null,
              obrigatorio: true,
            },
          ],
        },
      ],
      dominios: [],
    };

    const resumo = avaliarPendenciasRecurso(
      cfg,
      'Observation',
      'LEGADO_PARA_FHIR'
    );
    expect(resumo.pendentes).toHaveLength(0);
    expect(resumo.mapeados).toBe(resumo.total);
  });

  it('Cenário 2 e 3: DIRETA envia parametroConversao: null e CONSTANTE preserva "001" como string omitindo caminhoOrigem', () => {
    const regraDireta = serializarRegraParaContrato({
      tipoConversao: 'DIRETA',
      caminhoOrigem: '$.resultado',
      caminhoDestino: 'valueQuantity.value',
      parametroConversao: null,
      obrigatorio: true,
    });
    expect(regraDireta.parametroConversao).toBeNull();

    const regraConstante = serializarRegraParaContrato({
      tipoConversao: 'CONSTANTE',
      caminhoDestino: 'codigoFixo',
      parametroConversao: '001',
      obrigatorio: true,
    });
    expect(regraConstante.parametroConversao).toBe('001');
    expect(typeof regraConstante.parametroConversao).toBe('string');
    expect('caminhoOrigem' in regraConstante).toBe(false);
  });
});

describe('3. Mock fail-closed alinhado ao MotorConversao', () => {
  it('rejeita conversão com MAPEAMENTO_INEXISTENTE quando sentido está vazio ([])', async () => {
    const mock = criarMockMappingApi(MAPEAMENTO_BASICO_TESTE);
    const res = await mock.testarConversao({
      config: MAPEAMENTO_BASICO_TESTE,
      recurso: 'ServiceRequest',
      sentido: 'LEGADO_PARA_FHIR',
      exemploJson: EXEMPLOS_SINTETICOS.ServiceRequest.legado,
    });

    expect(res.sucesso).toBe(false);
    expect(res.payloadSaida).toBeUndefined();
    expect(res.erros[0]!.motivo).toContain('MAPEAMENTO_INEXISTENTE');
  });

  it('preserva configuração ativa se localStorage.setItem falhar ao salvar', async () => {
    const mock = criarMockMappingApi(CONFIG_INICIAL_SINTETICA);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });

    const novaCfg: MapeamentoConfig = {
      mapeamentos: [
        {
          recurso: 'Patient',
          toLegado: [],
          toFHIR: [
            {
              caminhoOrigem: '$.paciente.nome',
              caminhoDestino: 'name[0].text',
              tipoConversao: 'DIRETA',
              parametroConversao: null,
              obrigatorio: true,
            },
          ],
        },
      ],
      dominios: [],
    };

    const res = await mock.salvarConfiguracao(novaCfg);
    expect(res.sucesso).toBe(false);

    const ativaAtual = await mock.buscarConfiguracaoAtiva();
    expect(ativaAtual.mapeamentos[0]!.recurso).toBe('ServiceRequest');
  });

  it('converte ServiceRequest.toLegado (FHIR_PARA_LEGADO) e Observation.toFHIR (LEGADO_PARA_FHIR) com DIRETA, DOMINIO e CONSTANTE', async () => {
    const mock = criarMockMappingApi(MAPEAMENTO_BASICO_TESTE);

    // 1. ServiceRequest FHIR -> Legado
    const resToLegado = await mock.testarConversao({
      config: MAPEAMENTO_BASICO_TESTE,
      recurso: 'ServiceRequest',
      sentido: 'FHIR_PARA_LEGADO',
      exemploJson: EXEMPLOS_SINTETICOS.ServiceRequest.fhir,
    });
    expect(resToLegado.sucesso).toBe(true);
    expect(resToLegado.payloadSaida).toEqual({
      numeroPedido: 'PED-001',
      codigoExame: 'LAB-042',
      origem: 'CLINICA_DEMO',
    });

    // 2. Observation Legado -> FHIR (preserva tipo numérico 92.4 em DIRETA)
    const resToFhir = await mock.testarConversao({
      config: MAPEAMENTO_BASICO_TESTE,
      recurso: 'Observation',
      sentido: 'LEGADO_PARA_FHIR',
      exemploJson: OBSERVATION_LEGADO_GUIA,
    });
    expect(resToFhir.sucesso).toBe(true);
    expect(resToFhir.payloadSaida).toEqual(OBSERVATION_FHIR_GUIA);
  });

  it('rejeita propriedades herdadas do protótipo (ex.: toString, constructor) não cadastradas na tabela', async () => {
    const mock = criarMockMappingApi(MAPEAMENTO_BASICO_TESTE);
    const res = await mock.testarConversao({
      config: MAPEAMENTO_BASICO_TESTE,
      recurso: 'Observation',
      sentido: 'LEGADO_PARA_FHIR',
      exemploJson: {
        ...OBSERVATION_LEGADO_GUIA,
        situacao: 'toString',
      },
    });

    expect(res.sucesso).toBe(false);
    expect(res.payloadSaida).toBeUndefined();
    expect(res.erros.some((e) => e.motivo.includes('toString'))).toBe(true);
  });

  it('validarConfiguracao no modo mock reporta pendências FHIR apenas quando toFHIR tem regras', async () => {
    const mock = criarMockMappingApi(MAPEAMENTO_BASICO_TESTE);
    const configComPendencia = {
      ...MAPEAMENTO_BASICO_TESTE,
      mapeamentos: MAPEAMENTO_BASICO_TESTE.mapeamentos.map((m) =>
        m.recurso === 'ServiceRequest'
          ? {
              ...m,
              toFHIR: [
                {
                  caminhoDestino: 'resourceType',
                  tipoConversao: 'CONSTANTE' as const,
                  parametroConversao: 'ServiceRequest',
                  obrigatorio: true,
                },
              ],
            }
          : m
      ),
    };

    const resComPendencia = await mock.validarConfiguracao(configComPendencia);
    expect(resComPendencia.avisos.some((a) => a.local.startsWith('ServiceRequest.toFHIR'))).toBe(true);

    const resVazio = await mock.validarConfiguracao(MAPEAMENTO_BASICO_TESTE);
    expect(resVazio.avisos.some((a) => a.local.startsWith('ServiceRequest.toFHIR'))).toBe(false);
  });
});

describe('4. Adapter HTTP e contrato CT-04 (Cenário 6 e Cenário 7)', () => {
  it('rejeita resposta 200 com JSON vazio em /validar sem falso sucesso', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response('', { status: 200, headers: { 'Content-Type': 'application/json' } })
    );

    const res = await httpMappingApi.validarConfiguracao(CONFIG_INICIAL_SINTETICA);
    expect(res.sucesso).toBe(false);
    expect(res.erros[0]!.motivo).toContain('Esperado JSON explícito');
  });

  it('Cenário 7: conclui salvamento com HTTP 204 No Content sem chamar response.json()', async () => {
    const response204 = new Response(null, { status: 204 });
    const jsonSpy = vi.spyOn(response204, 'json');
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(response204);

    const res = await httpMappingApi.salvarConfiguracao(CONFIG_INICIAL_SINTETICA);
    expect(res.sucesso).toBe(true);
    expect(jsonSpy).not.toHaveBeenCalled();
  });

  it('Cenário 6: extrai detalhes de erro HTTP 422 com caminho estruturado e alvo de navegação para outra aba', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          erro: 'CONFIG_INVALIDA',
          mensagem: 'Configuração inválida',
          detalhes: [
            {
              caminho: 'mapeamentos[6].toFHIR[1].parametroConversao',
              mensagem: 'domínio inexistente: codigos_exames',
            },
          ],
        }),
        { status: 422, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const res = await httpMappingApi.salvarConfiguracao(CONFIG_INICIAL_SINTETICA);
    expect(res.sucesso).toBe(false);
    expect(res.erros[0]!.local).toBe('mapeamentos[6].toFHIR[1].parametroConversao');
    expect(res.erros[0]!.alvo).toEqual({
      recurso: 'Observation',
      sentido: 'LEGADO_PARA_FHIR',
      indiceRegra: 1,
      caminhoDestino: 'code.coding[0].code',
      nomeDominio: 'codigos_exames',
    });
  });
});

describe('5. Ingestão de JSON (UC-02) e Importação JSON/YAML (UC-04 / Cenário 8)', () => {
  it('rejeita JSON maior que 5 MB', () => {
    const fakeGrandao = 'a'.repeat(MAX_JSON_BYTES + 10);
    const res = validarEProcessarJsonTexto(fakeGrandao, 'teste_grande.json');
    expect(res.sucesso).toBe(false);
    expect(res.erros[0]!.motivo).toContain('5 MB');
  });

  it('processa JSON válido extraindo caminhos com índices [0]', () => {
    const res = validarEProcessarJsonTexto(
      JSON.stringify(EXEMPLOS_SINTETICOS.ServiceRequest.fhir),
      'exemplo_fhir.json'
    );
    expect(res.sucesso).toBe(true);
    expect(res.campos.some((c) => c.caminho === 'identifier[0].value')).toBe(true);
    expect(res.campos.some((c) => c.caminho === 'code.coding[0].code')).toBe(true);
  });

  it('trata arrays aninhados em extrairCamposSimples sem gerar caminhos inválidos', () => {
    const avisos: Array<{ local: string; motivo: string; severidade: 'ERRO' | 'AVISO' }> = [];
    const campos = extrairCamposSimples(
      {
        matriz: [[1, 2]],
        matrizObjetos: [[{ codigo: 'ABC' }]],
        matrizVazia: [[]],
      },
      '',
      avisos
    );

    expect(campos).toEqual([
      {
        caminho: 'matriz[0][0]',
        caminhoJsonPath: '$.matriz[0][0]',
        valorExemplo: '1',
        tipo: 'number',
      },
      {
        caminho: 'matrizObjetos[0][0].codigo',
        caminhoJsonPath: '$.matrizObjetos[0][0].codigo',
        valorExemplo: 'ABC',
        tipo: 'string',
      },
    ]);
    expect(campos.some((c) => /\.\d+/.test(c.caminho))).toBe(false);
    for (const campo of campos) {
      expect(analisarCaminhoDestino(campo.caminho).ok).toBe(true);
      expect(analisarCaminhoOrigem(campo.caminhoJsonPath!).ok).toBe(true);
    }
    expect(avisos).toHaveLength(1);
    expect(avisos[0]!.local).toBe('matrizVazia[0]');
  });

  it('importa arquivo de configuração YAML válido no formato MapeamentoConfig real', async () => {
    const yamlContent = `
mapeamentos:
  - recurso: ServiceRequest
    toLegado:
      - caminhoOrigem: $.identifier[0].value
        caminhoDestino: numeroPedido
        tipoConversao: DIRETA
        parametroConversao: null
        obrigatorio: true
    toFHIR: []
dominios: []
`;
    const file = new File([yamlContent], 'config.yaml', { type: 'text/yaml' });
    const res = await importarArquivoConfig(file, FHIR_CATALOG);
    expect(res.sucesso).toBe(true);
    expect(res.config?.mapeamentos[0]!.recurso).toBe('ServiceRequest');
    expect(res.config?.mapeamentos[0]!.toLegado[0]!.tipoConversao).toBe('DIRETA');
  });
});

describe('6. Tabelas de domínio: duplicidade, renomeação compartilhada e inversão (Cenários 4 e 5)', () => {
  it('Cenário 4: detecta códigos de origem duplicados antes de montar equivalencia', () => {
    const linhas = [
      { id: '1', valorLegado: '001', codigoFhir: 'LAB-01', rotulo: '' },
      { id: '2', valorLegado: '001', codigoFhir: 'LAB-02', rotulo: '' },
      { id: '3', valorLegado: '1', codigoFhir: 'LAB-01', rotulo: '' },
    ];
    const dups = detectarChavesDuplicadas(linhas);
    expect(dups).toEqual(['001']);
  });

  it('Cenário 5: renomeia um domínio compartilhado atualizando todas as referências em todos os recursos e sentidos', () => {
    const refsAntes = listarReferenciasDominio(
      CONFIG_INICIAL_SINTETICA,
      'codigos_exames'
    );
    expect(refsAntes).toHaveLength(4);

    const { configAtualizada, regrasAtualizadas } = renomearDominioNaConfig(
      CONFIG_INICIAL_SINTETICA,
      'codigos_exames',
      'exames_clinica_renomeado'
    );

    expect(regrasAtualizadas).toBe(4);
    expect(
      configAtualizada.dominios.some((d) => d.nome === 'exames_clinica_renomeado')
    ).toBe(true);
    expect(
      listarReferenciasDominio(configAtualizada, 'exames_clinica_renomeado')
    ).toHaveLength(4);
  });

  it('impede renomear domínio para um nome já existente ou vazio sem duplicar itens', () => {
    const { configAtualizada: confDup, regrasAtualizadas: qtdDup, erro: erroDup } =
      renomearDominioNaConfig(
        CONFIG_INICIAL_SINTETICA,
        'codigos_exames',
        'status_laudo'
      );

    expect(erroDup).toMatch(/Já existe um domínio com o nome "status_laudo"/i);
    expect(qtdDup).toBe(0);
    expect(confDup.dominios.filter((d) => d.nome === 'status_laudo')).toHaveLength(1);
    expect(confDup.dominios.some((d) => d.nome === 'codigos_exames')).toBe(true);
    expect(listarReferenciasDominio(confDup, 'codigos_exames')).toHaveLength(4);

    const { regrasAtualizadas: qtdVazio, erro: erroVazio } = renomearDominioNaConfig(
      CONFIG_INICIAL_SINTETICA,
      'codigos_exames',
      '   '
    );
    expect(erroVazio).toMatch(/não pode ser vazio/i);
    expect(qtdVazio).toBe(0);
  });

  it('detecta colisão N:1 ao criar tabela inversa', () => {
    const tabelaOriginal = {
      nome: 'TAB_STATUS',
      equivalencia: {
        ATIVO: 'active',
        EM_ANDAMENTO: 'active',
      },
    };
    const { colisoes } = criarTabelaInversa(tabelaOriginal);
    expect(colisoes).toContain('active');
  });
});
