import { describe, expect, it } from 'vitest';
import { validarMapeamentoPorSentido } from '../utils/validarMapeamentoPorSentido';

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
        { ...direta, tipoConversao: 'TRANSFORMACAO', caminhoDestino: 'data', parametroConversao: 'data_para_iso' },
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
});
