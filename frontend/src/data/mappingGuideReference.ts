import type { RecursoFhir } from '../types/domain';

export const RECURSOS_GUIA: Record<RecursoFhir, string> = {
  ServiceRequest: 'Pedido ou solicitação de exame.',
  Observation: 'Resultado individual, como uma glicose de 92,4 mg/dL.',
  DiagnosticReport: 'Laudo que reúne os resultados de um pedido.',
  Patient: 'Dados do paciente, como nome e data de nascimento.',
  Specimen: 'Dados da amostra, como data e hora da coleta.',
  Practitioner: 'Dados do profissional de saúde.',
  PractitionerRole: 'Papel e vínculo do profissional com uma instituição.',
  Organization: 'Instituição de saúde, como laboratório ou clínica.',
};

export const PEDIDO_GUIA = {
  resourceType: 'ServiceRequest',
  identifier: [{ system: 'https://clinica.example/identificadores/pedidos', value: 'PED-001' }],
  subject: { reference: 'Patient/pac-001' },
  code: { coding: [{ system: 'http://loinc.org', code: '2345-7' }] },
};

export const CAMINHOS_GUIA = [
  ['$.identifier[0].value', '"PED-001"', 'Dentro de identifier, leia o value do primeiro item.'],
  ['$.code.coding[0].code', '"2345-7"', 'Dentro de code, leia o code do primeiro item de coding.'],
  ['$', 'Documento inteiro', 'Use em fórmulas que precisam da entrada inteira. Essa origem não permite inversão automática.'],
] as const;

export const CORRECOES_CAMINHOS_GUIA = [
  ['subject.reference', '$.subject.reference', 'Comece a leitura pelo símbolo $.'],
  ['$.identifier[0].value', 'identifier[0].value', 'Comece a escrita pelo nome do primeiro campo.'],
  ['[-1] ou [01]', '[0] ou [1]', 'Use posições a partir de zero, sem zero extra à esquerda.'],
  ['[*], .. ou [?(@...)]', '[0]', 'Use uma posição fixa ou, para buscas mais elaboradas, uma fórmula JSONata.'],
  ['coding[1].code sem coding[0]', 'coding[0].code', 'Na saída, preencha a lista a partir do primeiro item, sem pular posições.'],
  ['paciente e paciente.nome', 'paciente.nome', 'Escolha entre gravar o objeto paciente inteiro ou gravar seus campos separadamente.'],
] as const;

export const FORMATOS_DATA_GUIA = [
  ['uuuu', 'Ano com 4 dígitos (obrigatório no modo estrito; use y somente com a era G)', '2026'],
  ['G', 'Era (ex.: d.C. ou AD); só necessária se usar y em vez de uuuu', 'd.C.'],
  ['MM', 'Mês de 01 a 12', '01'],
  ['dd', 'Dia do mês de 01 a 31', '15'],
  ['HH', 'Hora no relógio de 24 horas, de 00 a 23', '09'],
  ['mm', 'Minutos de 00 a 59', '30'],
  ['ss', 'Segundos de 00 a 59', '00'],
  ['.SSS', 'Milissegundos com 3 dígitos', '.123'],
  ['XXX', 'Offset ISO-8601 (diferença em relação a UTC, ou Z)', '-03:00'],
  ['FHIR_DATE_TIME', 'Data e hora completas em FHIR, com fuso', '2026-01-15T09:30:00-03:00'],
] as const;

type ExemploData = {
  titulo: string;
  casos: { titulo?: string; entrada: string; regra: string; saida: string; dica: string }[];
};

export const EXEMPLOS_DATA_GUIA: ExemploData[] = [
  {
    titulo: 'Data de nascimento em Patient',
    casos: [{
      entrada: '"15/01/1990"',
      regra: 'formatar_data(dd/MM/uuuu, uuuu-MM-dd)',
      saida: '"1990-01-15"',
      dica: 'Para a volta, troque a ordem dos dois formatos.',
    }],
  },
  {
    titulo: 'Data e hora de coleta em Specimen',
    casos: [{
      entrada: '"20260115 093000"',
      regra: 'formatar_data(uuuuMMdd HHmmss, dd/MM/uuuu HH:mm:ss)',
      saida: '"15/01/2026 09:30:00"',
      dica: 'A regra muda a apresentação e mantém o mesmo horário.',
    }],
  },
  {
    titulo: 'Data e hora com fuso em Specimen',
    casos: [
      {
        titulo: 'Origem posicional (sem fuso na entrada)',
        entrada: '"20260115 093000"',
        regra: 'formatar_data(uuuuMMdd HHmmss, FHIR_DATE_TIME, America/Fortaleza)',
        saida: '"2026-01-15T09:30:00-03:00"',
        dica: 'Como a entrada não informa o fuso, o 3º argumento posicional (ou zonaOrigem=) interpreta o valor no horário local de Fortaleza (−03:00).',
      },
      {
        titulo: 'Origem e destino nomeados (zonaOrigem= e zonaDestino=)',
        entrada: '"20260115 093000"',
        regra: 'formatar_data(uuuuMMdd HHmmss, FHIR_DATE_TIME, zonaOrigem=America/Fortaleza, zonaDestino=UTC)',
        saida: '"2026-01-15T12:30:00Z"',
        dica: 'A conversão soma três horas. 9h30 em Fortaleza corresponde a 12h30 em UTC.',
      },
      {
        titulo: 'Somente zonaDestino= (entrada já inclui fuso ou offset)',
        entrada: '"2026-01-15T02:30:00Z"',
        regra: 'formatar_data(FHIR_DATE_TIME, uuuuMMdd HHmmss, zonaDestino=America/Fortaleza)',
        saida: '"20260114 233000"',
        dica: 'Somente zonaDestino= só é válido quando o formato de entrada já traz fuso ou offset (como FHIR_DATE_TIME ou XXX). Sem fuso na entrada, o motor exige zonaOrigem= e rejeita com CONFIGURACAO_INVALIDA.',
      },
      {
        titulo: 'Padrões com vírgula ou parênteses entre aspas duplas',
        entrada: '"2026-01-15T12:30:00.123Z"',
        regra: 'formatar_data("uuuu-MM-dd\'T\'HH:mm:ss.SSSXXX", "dd/MM/uuuu, HH:mm:ss", zonaDestino=America/Fortaleza)',
        saida: '"15/01/2026, 09:30:00"',
        dica: 'Quando um padrão contém vírgula ou parênteses, envolva o argumento em aspas duplas (").',
      },
    ],
  },
];

export const EXEMPLO_JSONATA_GUIA = {
  status: 'final',
  valueQuantity: { value: 92.4 },
};

export const FORMULA_DECIMAL_GUIA = "$number($replace($valor, ',', '.'))";

export const FORMULAS_GUIA = [
  {
    titulo: 'Juntar e cortar textos',
    entrada: '"001024"',
    formula: "$substring($valor, 0, 3) & '.' & $substring($valor, 3)",
    saida: '"001.024"',
    passos: [
      'Em um identificador de Practitioner, $substring($valor, 0, 3) pega os 3 primeiros caracteres, "001". As posições começam em 0.',
      '$substring($valor, 3) pega o restante, "024".',
      'O operador & junta as duas partes com um ponto no meio.',
    ],
  },
  {
    titulo: 'Trocar o separador decimal',
    entrada: '92.4 (número)',
    formula: "$replace($string($valor), '.', ',')",
    saida: '"92,4" (texto)',
    passos: [
      '$string($valor) transforma o número 92.4 no texto "92.4".',
      '$replace(..., \'.\', \',\') troca o ponto por vírgula.',
    ],
  },
  {
    titulo: 'Decidir com se, então e senão',
    entrada: '92.4 ou campo ausente',
    formula: "($exists($valor) and $valor != null)\n  ? $replace($string($valor), '.', ',')\n  : null",
    saida: '"92,4" ou null',
    passos: [
      'Antes do ?: $exists pergunta se o campo existe, e a segunda parte verifica se o valor é diferente de null.',
      'Entre ? e : está a saída se a resposta for sim. O número vira texto com vírgula.',
      'Depois de : está a saída se a resposta for não. Nesse caso, a fórmula devolve null.',
    ],
  },
  {
    titulo: 'Encontrar um item dentro de uma lista',
    entrada: 'Lista em $.identifier do ServiceRequest acima',
    formula: `(
  $ids := $valor[system = 'https://clinica.example/identificadores/pedidos'];
  $assert($count($ids) <= 1, 'Mais de um identificador do pedido no sistema da clínica');
  $ids.value
)`,
    saida: '"PED-001"',
    passos: [
      '$ids := guarda apenas os itens cujo system é o identificador usado pela clínica.',
      '$count conta os itens encontrados. Se houver mais de um, $assert interrompe a conversão com o aviso mostrado na fórmula.',
      '$ids.value lê o valor encontrado. Se a lista ficar vazia, a regra decide entre omitir o campo e indicar que ele é obrigatório.',
    ],
  },
  {
    titulo: 'Exigir um campo só em certas situações',
    entrada: 'status "final" ou "preliminary"',
    formula: "status = 'final'",
    saida: 'true para "final", false para "preliminary"',
    passos: [
      'Com a regra marcada como obrigatória, coloque a fórmula em condicaoObrigatoriedade.',
      'A pergunta olha o status no JSON inteiro. A resposta precisa ser verdadeiro ou falso (booleano).',
      'Se a resposta for verdadeira, valueQuantity.value é obrigatório. Para um resultado preliminar, ele pode ficar ausente.',
    ],
  },
] as const;

export const QUAL_REGRA_ESCOLHER_GUIA = [
  ['Copiar campo mantendo o tipo', 'DIRETA', 'Editor visual'],
  ['Gravar texto fixo (ex.: resourceType ou system)', 'CONSTANTE', 'Editor visual'],
  ['Traduzir códigos entre tabelas (ex.: exame, status)', 'DOMINIO', 'Editor visual'],
  ['Limpar dígitos, converter vírgula decimal ou formatar data/fuso', 'TRANSFORMACAO', 'JSON/YAML (Prévia do mapeamento)'],
  ['Combinar campos, filtrar listas ou formatar número para texto', 'EXPRESSAO', 'JSON/YAML (Prévia do mapeamento)'],
  ['Exigir um campo só quando outro campo atender uma condição', 'condicaoObrigatoriedade', 'JSON/YAML (Prévia do mapeamento)'],
] as const;

export const EXEMPLOS_CONFIG_AVANCADAS_GUIA = [
  {
    titulo: 'Exemplo JSON · TRANSFORMACAO (para_decimal)',
    descricao: 'Converte resultado textual com vírgula ("92,4") em número JSON (92.4) no sentido Legado → FHIR.',
    config: {
      mapeamentos: [
        {
          recurso: 'Observation',
          toFHIR: [
            { caminhoDestino: 'resourceType', tipoConversao: 'CONSTANTE', parametroConversao: 'Observation', obrigatorio: true },
            { caminhoDestino: 'status', tipoConversao: 'CONSTANTE', parametroConversao: 'final', obrigatorio: true },
            { caminhoDestino: 'code.coding[0].system', tipoConversao: 'CONSTANTE', parametroConversao: 'http://loinc.org', obrigatorio: true },
            { caminhoOrigem: '$.codigoExame', caminhoDestino: 'code.coding[0].code', tipoConversao: 'DIRETA', parametroConversao: null, obrigatorio: true },
            { caminhoOrigem: '$.resultado', caminhoDestino: 'valueQuantity.value', tipoConversao: 'TRANSFORMACAO', parametroConversao: 'para_decimal', obrigatorio: true },
          ],
          toLegado: [],
        },
      ],
      dominios: [],
    },
  },
  {
    titulo: 'Exemplo JSON · EXPRESSAO (JSONata)',
    descricao: 'Formata o número FHIR (92.4) para texto com vírgula ("92,4") no sentido FHIR → Legado quando o valor existe.',
    config: {
      mapeamentos: [
        {
          recurso: 'Observation',
          toFHIR: [],
          toLegado: [
            { caminhoOrigem: '$.code.coding[0].code', caminhoDestino: 'codigoExame', tipoConversao: 'DIRETA', parametroConversao: null, obrigatorio: true },
            { caminhoOrigem: '$.status', caminhoDestino: 'situacao', tipoConversao: 'DIRETA', parametroConversao: null, obrigatorio: true },
            {
              caminhoOrigem: '$.valueQuantity.value',
              caminhoDestino: 'resultado',
              tipoConversao: 'EXPRESSAO',
              parametroConversao: "($exists($valor) and $valor != null) ? $replace($string($valor), '.', ',') : null",
              obrigatorio: false,
            },
          ],
        },
      ],
      dominios: [],
    },
  },
  {
    titulo: 'Exemplo JSON · condicaoObrigatoriedade',
    descricao: 'Exige valueQuantity.value apenas quando situacao = \'LIBERADO\'. Só atua quando obrigatorio é true.',
    config: {
      mapeamentos: [
        {
          recurso: 'Observation',
          toFHIR: [
            { caminhoDestino: 'resourceType', tipoConversao: 'CONSTANTE', parametroConversao: 'Observation', obrigatorio: true },
            { caminhoDestino: 'status', tipoConversao: 'CONSTANTE', parametroConversao: 'final', obrigatorio: true },
            { caminhoDestino: 'code.coding[0].system', tipoConversao: 'CONSTANTE', parametroConversao: 'http://loinc.org', obrigatorio: true },
            { caminhoOrigem: '$.codigoExame', caminhoDestino: 'code.coding[0].code', tipoConversao: 'DIRETA', parametroConversao: null, obrigatorio: true },
            {
              caminhoOrigem: '$.resultado',
              caminhoDestino: 'valueQuantity.value',
              tipoConversao: 'TRANSFORMACAO',
              parametroConversao: 'para_decimal',
              obrigatorio: true,
              condicaoObrigatoriedade: "situacao = 'LIBERADO'",
            },
          ],
          toLegado: [],
        },
      ],
      dominios: [],
    },
  },
] as const;

export const TABELA_ERROS_GUIA = [
  ['CAMPO_OBRIGATORIO', 'Campo de origem ausente, null ou texto vazio/só com espaços com obrigatorio: true (ou condição verdadeira).', 'Envie o valor na entrada, torne a regra opcional (obrigatorio: false) ou ajuste condicaoObrigatoriedade.'],
  ['CODIGO_SEM_EQUIVALENCIA', 'Valor informado não existe na tabela de domínio (a busca diferencia maiúsculas e minúsculas).', 'Cadastre a equivalência na aba Domínios ou corrija a grafia do código na entrada.'],
  ['VALOR_INVALIDO', 'Dado incompatível com a regra (ex.: data/hora inexistente ou ambígua no fuso, texto não numérico em para_decimal, condição que não retorna booleano).', 'Corrija o payload de entrada ou ajuste a expressão para retornar true/false.'],
  ['CONFIGURACAO_INVALIDA', 'Erro na regra ou tabela (ex.: formatar_data com y sem era G, fuso IANA inválido, zonaDestino= sem fuso na entrada, JSONata inválido, tabela inversa ambígua).', 'Revise a sintaxe da função/fórmula, o fuso IANA e os pares da tabela de domínio.'],
  ['DESTINO_CONFLITANTE', 'Duas regras gravam no mesmo caminho de destino ou um caminho pai conflita com um filho (ex.: paciente e paciente.nome).', 'Mantenha apenas uma regra por caminhoDestino e evite misturar objeto pai com subcampos.'],
] as const;
