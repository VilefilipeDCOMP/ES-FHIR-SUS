import { describe, expect, it } from 'vitest';
import { FHIR_CATALOG } from '../data/fhirCatalog';
import { validarConfiguracaoDesconhecida } from '../utils/configSchema';
import {
  avaliarPendenciasRecurso,
  serializarRegraParaContrato,
} from '../utils/mappingValidation';
import {
  validarMapeamentoPorSentido,
  validarParametroTransformacao,
} from '../utils/validarMapeamentoPorSentido';

type Mapeamento = Parameters<typeof validarMapeamentoPorSentido>[0];
type Regra = Mapeamento['toFHIR'][number];

const direta: Regra = {
  tipoConversao: 'DIRETA',
  caminhoOrigem: '$',
  caminhoDestino: 'status',
  parametroConversao: null,
  obrigatorio: false,
};

describe('Validação do progresso por sentido', () => {
  it('mede a cobertura por destino no FHIR e agrupa caminhos alternativos', () => {
    const mapeamento: Mapeamento = {
      recurso: 'Observation',
      toLegado: [{ ...direta, caminhoOrigem: '', caminhoDestino: 'intent' }],
      toFHIR: [
        { ...direta, parametroConversao: 'resíduo' },
        { ...direta, caminhoOrigem: undefined, tipoConversao: 'CONSTANTE', parametroConversao: 'final' },
        { ...direta, caminhoDestino: 'code.text' },
      ],
    };
    const resumo = validarMapeamentoPorSentido(mapeamento, 'toFHIR', [], [
      'status', 'intent', { rotulo: 'Código da observação', caminhosAceitos: ['code.text', 'code.coding[0].code'] },
    ]);

    expect(resumo).toMatchObject({
      texto: '2 de 3 campos obrigatórios do FHIR mapeados', percentual: 67, totalErros: 1, totalAvisos: 3,
    });
    expect(resumo.erros).toEqual([expect.objectContaining({ campoDestino: 'intent', severidade: 'ERRO' })]);
    expect(resumo.avisos.map(({ local }) => local)).toEqual([
      'Observation.toFHIR[0].caminhoDestino',
      'Observation.toFHIR[0].parametroConversao',
      'Observation.toFHIR[1].caminhoDestino',
    ]);
  });

  it('conta como prontas somente regras do legado sem erros, mesmo que tenham avisos', () => {
    const mapeamento: Mapeamento = {
      recurso: 'Patient',
      toFHIR: [{ ...direta, caminhoOrigem: '' }],
      toLegado: [
        direta,
        { ...direta, caminhoDestino: ' status ' },
        { ...direta, caminhoDestino: 'nome', parametroConversao: 'resíduo', condicaoObrigatoriedade: '$exists($raiz.nome)' },
        { tipoConversao: 'CONSTANTE', caminhoDestino: 'codigo', parametroConversao: '0', obrigatorio: true },
        { ...direta, tipoConversao: 'TRANSFORMACAO', caminhoOrigem: ' ', caminhoDestino: null },
      ],
    };
    const resumo = validarMapeamentoPorSentido(mapeamento, 'toLegado', [], ['identifier']);

    expect(resumo).toMatchObject({
      texto: '2 de 5 regras prontas (1 obrigatória)', percentual: 40, totalErros: 5, totalAvisos: 2,
    });
    expect(resumo.erros.map(({ alvo }) => alvo?.indiceRegra)).toEqual([0, 1, 4, 4, 4]);
    expect(resumo.avisos.map(({ alvo }) => alvo?.indiceRegra)).toEqual([2, 2]);
  });

  it.each(['toFHIR', 'toLegado'] as const)('compila JSONata e verifica parâmetros e domínios em %s', (sentido) => {
    const mapeamento: Mapeamento = {
      recurso: 'Patient',
      toFHIR: [],
      toLegado: [],
      [sentido]: [
        { ...direta, tipoConversao: 'EXPRESSAO', caminhoDestino: 'expr', parametroConversao: '$sum([1, 2)' },
        { ...direta, caminhoDestino: 'cond', condicaoObrigatoriedade: '($raiz.a =)' },
        { ...direta, tipoConversao: 'DOMINIO', caminhoDestino: 'inexistente', parametroConversao: 'ausente' },
        { ...direta, tipoConversao: 'DOMINIO', caminhoDestino: 'presente', parametroConversao: 'codigos' },
        { ...direta, tipoConversao: 'TRANSFORMACAO', caminhoDestino: 'data', parametroConversao: 'formatar_data(dd/MM/uuuu, uuuu-MM-dd)' },
        { ...direta, tipoConversao: 'EXPRESSAO', caminhoDestino: 'apenas_compilar', parametroConversao: '$error("não executar")' },
      ],
    };
    const resumo = validarMapeamentoPorSentido(mapeamento, sentido, [{ nome: 'codigos', equivalencia: { A: 'B' } }], []);

    expect(resumo.totalErros).toBe(3);
    expect(resumo.totalAvisos).toBe(sentido === 'toLegado' ? 1 : 0);
    expect(resumo.erros.map(({ local, motivo }) => [local, motivo])).toEqual([
      [`Patient.${sentido}[0].parametroConversao`, expect.stringContaining('Sintaxe JSONata inválida')],
      [`Patient.${sentido}[1].condicaoObrigatoriedade`, expect.stringContaining('Sintaxe JSONata inválida')],
      [`Patient.${sentido}[2].parametroConversao`, expect.stringContaining('não existe')],
    ]);
  });

  it('usa 0% no legado vazio e 100% para um recurso sem campos obrigatórios FHIR', () => {
    const mapeamento: Mapeamento = { recurso: 'Patient', toFHIR: [], toLegado: [] };

    expect(validarMapeamentoPorSentido(mapeamento, 'toLegado', [], ['status'])).toEqual({
      texto: 'Nenhuma regra configurada', percentual: 0, totalErros: 0, totalAvisos: 0, erros: [], avisos: [],
    });
    expect(validarMapeamentoPorSentido(mapeamento, 'toFHIR', [], [])).toMatchObject({ percentual: 100, totalErros: 0 });
  });

  it.each([
    'apenas_numeros',
    ' apenas_numeros ',
    'para_decimal',
    'formatar_data(uuuu-MM-dd, dd/MM/uuuu)',
    'formatar_data(dd/MM/yyyy G, uuuu-MM-dd)',
    'formatar_data(FHIR_DATE_TIME, uuuuMMdd HHmmss, zonaDestino=America/Fortaleza)',
    'formatar_data(uuuuMMdd HHmmss, FHIR_DATE_TIME, America/Fortaleza)',
    'formatar_data(uuuuMMdd HHmmss, FHIR_DATE_TIME, zonaOrigem=America/Fortaleza, zonaDestino=UTC)',
    'formatar_data(uuuuMMdd HHmmss, FHIR_DATE_TIME, zonaOrigem=UTC-03:00)',
    'formatar_data(uuuuMMdd HHmmss, FHIR_DATE_TIME, zonaOrigem=GMT-03:00, zonaDestino=UT)',
    'formatar_data(uuuuMMdd HHmmss, FHIR_DATE_TIME, UT+03:30)',
    'formatar_data(uuuuMMdd HHmmss, FHIR_DATE_TIME, zonaOrigem=UTC-3, zonaDestino=GMT+0)',
    'formatar_data(uuuuMMdd HHmmss, FHIR_DATE_TIME, zonaOrigem=-03:00, zonaDestino=UTC+18:00:00)',
  ])('aceita transformação válida do catálogo: %s', (parametro) => {
    expect(validarParametroTransformacao(parametro)).toBeNull();
  });

  it.each([
    '',
    '   ',
    'data_para_iso',
    'formatar_data(uuuuMMdd)',
    'formatar_data(uuuuMMdd, #)',
    'formatar_data(uuuuMMdd HHmmss, FHIR_DATE_TIME, America/Inexistente)',
    'formatar_data(uuuuMMdd HHmmss, FHIR_DATE_TIME, zonaOrigem=UTC+18:00:01)',
    'formatar_data(uuuuMMdd HHmmss, FHIR_DATE_TIME, zonaOrigem=UTC+3:00)',
    'formatar_data(uuuuMMdd HHmmss, FHIR_DATE_TIME, zonaOrigem=UTC+Z)',
    'formatar_data(uuuuMMdd HHmmss, FHIR_DATE_TIME, zonaOrigem=utc-03:00)',
    'formatar_data(uuuuMMdd HHmmss, FHIR_DATE_TIME, zonaOrigem=+03:3015)',
    'formatar_data(uuuuMMdd, FHIR_DATE_TIME)',
    'formatar_data(uuuuMMdd HHmmss, FHIR_DATE_TIME)',
    'formatar_data(uuuuMMdd HHmmss, uuuu-MM-dd HH:mm:ss, zonaDestino=UTC)',
    'formatar_data(dd/MM/yyyy, uuuu-MM-dd)',
    'formatar_data(uuuu-MM-dd, dd/MM/yyyy)',
    'formatar_data(uuuuMMdd, dd/MM/uuuu, UTC)',
    'formatar_data(uuuuMMdd HHmmss, FHIR_DATE_TIME, zonaOrigem=UTC, zonaOrigem=America/Fortaleza)',
  ])('rejeita transformação inválida ou incompatível: %s', (parametro) => {
    expect(validarParametroTransformacao(parametro)).not.toBeNull();
  });

  it('valida TRANSFORMACAO, EXPRESSAO e condicaoObrigatoriedade no schema, pendências e serialização', () => {
    const mapeamentoInvalido: Mapeamento = {
      recurso: 'Patient',
      toFHIR: [
        {
          ...direta,
          tipoConversao: 'TRANSFORMACAO',
          caminhoDestino: 'birthDate',
          parametroConversao: 'formatar_data(dd/MM/yyyy, uuuu-MM-dd)',
        },
      ],
      toLegado: [],
    };
    const resumoSentido = validarMapeamentoPorSentido(mapeamentoInvalido, 'toFHIR', [], []);
    expect(resumoSentido.erros).toContainEqual(
      expect.objectContaining({
        local: 'Patient.toFHIR[0].parametroConversao',
        severidade: 'ERRO',
      })
    );

    const configInvalida = {
      mapeamentos: [
        {
          recurso: 'Observation' as const,
          toLegado: [
            {
              caminhoOrigem: '$',
              caminhoDestino: 'resultado',
              tipoConversao: 'EXPRESSAO' as const,
              parametroConversao: '($valor +',
              obrigatorio: true,
              condicaoObrigatoriedade: '(',
            },
          ],
          toFHIR: [
            {
              caminhoOrigem: '$.data',
              caminhoDestino: 'effectiveDateTime',
              tipoConversao: 'TRANSFORMACAO' as const,
              parametroConversao: 'formatar_data(uuuuMMdd, FHIR_DATE_TIME)',
              obrigatorio: false,
            },
          ],
        },
      ],
      dominios: [],
    };

    const schemaInvalido = validarConfiguracaoDesconhecida(configInvalida, FHIR_CATALOG);
    expect(schemaInvalido.ok).toBe(false);
    expect(schemaInvalido.erros.map((e) => e.local)).toEqual(
      expect.arrayContaining([
        'mapeamentos[0].toLegado[0].parametroConversao',
        'mapeamentos[0].toLegado[0].condicaoObrigatoriedade',
        'mapeamentos[0].toFHIR[0].parametroConversao',
      ])
    );

    const pendenciasLegado = avaliarPendenciasRecurso(configInvalida, 'Observation', 'FHIR_PARA_LEGADO');
    expect(pendenciasLegado.errosUx).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          local: 'mapeamentos[0].toLegado[0].parametroConversao',
          alvo: expect.objectContaining({ recurso: 'Observation', sentido: 'FHIR_PARA_LEGADO', indiceRegra: 0 }),
        }),
        expect.objectContaining({
          local: 'mapeamentos[0].toLegado[0].condicaoObrigatoriedade',
          alvo: expect.objectContaining({ recurso: 'Observation', sentido: 'FHIR_PARA_LEGADO', indiceRegra: 0 }),
        }),
      ])
    );

    const serializada = serializarRegraParaContrato({
      tipoConversao: 'TRANSFORMACAO',
      caminhoOrigem: ' $.data ',
      caminhoDestino: ' effectiveDateTime ',
      parametroConversao: '  formatar_data(uuuuMMdd HHmmss, FHIR_DATE_TIME, America/Fortaleza)  ',
      obrigatorio: true,
      condicaoObrigatoriedade: '   ',
    });
    expect(serializada).toEqual({
      tipoConversao: 'TRANSFORMACAO',
      caminhoOrigem: '$.data',
      caminhoDestino: 'effectiveDateTime',
      parametroConversao: 'formatar_data(uuuuMMdd HHmmss, FHIR_DATE_TIME, America/Fortaleza)',
      obrigatorio: true,
    });
    expect('condicaoObrigatoriedade' in serializada).toBe(false);

    const schemaValido = validarConfiguracaoDesconhecida({
      mapeamentos: [
        {
          recurso: 'Patient',
          toLegado: [],
          toFHIR: [
            {
              caminhoOrigem: '$.nasc',
              caminhoDestino: 'birthDate',
              tipoConversao: 'TRANSFORMACAO',
              parametroConversao: '  formatar_data(dd/MM/uuuu, uuuu-MM-dd) ',
              obrigatorio: false,
              condicaoObrigatoriedade: '  $exists($raiz.nasc) ',
            },
            {
              caminhoOrigem: '$.criadoEm',
              caminhoDestino: 'meta.lastUpdated',
              tipoConversao: 'TRANSFORMACAO',
              parametroConversao: 'formatar_data(uuuuMMdd HHmmss, FHIR_DATE_TIME, zonaOrigem=UTC-03:00)',
              obrigatorio: false,
            },
            {
              caminhoOrigem: '$.nome',
              caminhoDestino: 'name[0].text',
              tipoConversao: 'DIRETA',
              parametroConversao: null,
              obrigatorio: true,
              condicaoObrigatoriedade: null,
            },
          ],
        },
      ],
      dominios: [],
    });
    expect(schemaValido.ok).toBe(true);
    expect(schemaValido.config?.mapeamentos[0]?.toFHIR[0]).toMatchObject({
      parametroConversao: 'formatar_data(dd/MM/uuuu, uuuu-MM-dd)',
      condicaoObrigatoriedade: '$exists($raiz.nasc)',
    });
    expect(schemaValido.config?.mapeamentos[0]?.toFHIR[1]).toMatchObject({
      parametroConversao: 'formatar_data(uuuuMMdd HHmmss, FHIR_DATE_TIME, zonaOrigem=UTC-03:00)',
    });
    expect('condicaoObrigatoriedade' in schemaValido.config!.mapeamentos[0]!.toFHIR[2]!).toBe(false);
  });
});
