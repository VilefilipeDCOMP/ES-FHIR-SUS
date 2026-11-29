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
  ['uuuu', 'Ano com 4 dígitos', '2026'],
  ['MM', 'Mês de 01 a 12', '01'],
  ['dd', 'Dia do mês de 01 a 31', '15'],
  ['HH', 'Hora no relógio de 24 horas, de 00 a 23', '09'],
  ['mm', 'Minutos de 00 a 59', '30'],
  ['ss', 'Segundos de 00 a 59', '00'],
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
        titulo: 'Ida do legado para FHIR',
        entrada: '"20260115 093000"',
        regra: 'formatar_data(uuuuMMdd HHmmss, FHIR_DATE_TIME, America/Fortaleza)',
        saida: '"2026-01-15T09:30:00-03:00"',
        dica: 'Como a entrada não informa o fuso, a regra interpreta o valor no horário local de Fortaleza (−03:00 neste exemplo).',
      },
      {
        titulo: 'Conversão para UTC',
        entrada: '"20260115 093000"',
        regra: 'formatar_data(uuuuMMdd HHmmss, FHIR_DATE_TIME, zonaOrigem=America/Fortaleza, zonaDestino=UTC)',
        saida: '"2026-01-15T12:30:00Z"',
        dica: 'A conversão soma três horas. 9h30 em Fortaleza corresponde a 12h30 em UTC neste exemplo.',
      },
      {
        titulo: 'Volta de FHIR para o legado',
        entrada: '"2026-01-15T02:30:00Z"',
        regra: 'formatar_data(FHIR_DATE_TIME, uuuuMMdd HHmmss, zonaDestino=America/Fortaleza)',
        saida: '"20260114 233000"',
        dica: 'A conversão subtrai três horas. Em Fortaleza, o horário cai às 23h30 do dia anterior.',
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
      'A pergunta olha o status no JSON inteiro. A resposta precisa ser verdadeiro ou falso.',
      'Se a resposta for verdadeira, valueQuantity.value é obrigatório. Para um resultado preliminar, ele pode ficar ausente.',
    ],
  },
] as const;
