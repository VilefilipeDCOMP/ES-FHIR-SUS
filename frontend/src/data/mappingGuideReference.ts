import type {
  MapeamentoConfig,
  RecursoFhir,
  TipoConversao,
  TipoConversaoAvancada,
} from '../types/domain';

export const RECURSOS_GUIA: Record<RecursoFhir, string> = {
  ServiceRequest: 'Pedido ou solicitação de exame laboratorial.',
  Observation: 'Resultado individual de exame, como uma glicose de 92,4 mg/dL.',
  DiagnosticReport: 'Laudo que consolida os resultados de um pedido.',
  Patient: 'Cadastro do paciente, como CPF, nome e data de nascimento.',
  Specimen: 'Amostra biológica coletada, com tipo e horário da coleta.',
  Practitioner: 'Cadastro do profissional de saúde (ex.: médico ou biomédico).',
  PractitionerRole: 'Vínculo e função exercida pelo profissional na instituição.',
  Organization: 'Instituição de saúde, como laboratório, clínica ou hospital.',
};

export const PEDIDO_GUIA = {
  resourceType: 'ServiceRequest',
  identifier: [{ system: 'https://clinica.example/identificadores/pedidos', value: 'PED-001' }],
  subject: { reference: 'Patient/pac-001' },
  code: { coding: [{ system: 'http://loinc.org', code: '2345-7' }] },
};

export const CAMINHOS_GUIA = [
  ['$.identifier[0].value', '"PED-001"', 'Dentro da lista identifier, lê o campo value do primeiro item.'],
  ['$.code.coding[0].code', '"2345-7"', 'Dentro de code, lê o campo code do primeiro item de coding.'],
  ['$', 'Documento inteiro', 'Entrega todo o JSON de entrada em $valor para expressões que combinam vários campos.'],
] as const;

export const CORRECOES_CAMINHOS_GUIA = [
  ['subject.reference', '$.subject.reference', 'Na leitura (caminhoOrigem), comece sempre pelo símbolo $.'],
  ['$.identifier[0].value', 'identifier[0].value', 'Na escrita (caminhoDestino), comece direto pelo nome do primeiro campo, sem $.'],
  ['[-1] ou [01]', '[0] ou [1]', 'Use posições inteiras a partir de zero, sem zeros extras à esquerda.'],
  ['[*], .. ou [?(@...)]', '[0] ou EXPRESSAO', 'No caminho de origem use índice fixo; para buscar itens por filtro, use JSONata.'],
  ['coding[1].code sem coding[0]', 'coding[0].code', 'Na saída, preencha listas em sequência contínua a partir de [0].'],
  ['paciente e paciente.nome', 'paciente.nome', 'Não grave um valor escalar e um objeto aninhado no mesmo nó pai.'],
] as const;

export const TIPOS_CONVERSAO_GUIA: ReadonlyArray<{
  tipo: TipoConversao | TipoConversaoAvancada;
  quandoUsar: string;
}> = [
  {
    tipo: 'DIRETA',
    quandoUsar:
      'Copia o valor de um campo para outro mantendo o tipo original (texto, número, booleano, lista ou objeto).',
  },
  {
    tipo: 'CONSTANTE',
    quandoUsar:
      'Grava sempre o mesmo texto fixo no destino, como resourceType ("Observation") ou um URI de sistema ("http://loinc.org").',
  },
  {
    tipo: 'DOMINIO',
    quandoUsar:
      'Traduz códigos equivalentes entre sistemas (ex.: "LAB-042" ↔ "2345-7" ou "LIBERADO" ↔ "final") usando uma tabela de domínio.',
  },
  {
    tipo: 'TRANSFORMACAO',
    quandoUsar:
      'Aplica funções prontas para extrair somente números, converter texto decimal em número JSON ou formatar datas, horas e fusos.',
  },
  {
    tipo: 'EXPRESSAO',
    quandoUsar:
      'Calcula o valor com uma fórmula JSONata para combinar campos do payload, filtrar itens em listas ou aplicar condições.',
  },
];

export const FORMATOS_DATA_GUIA = [
  ['uuuu', 'Ano do calendário com 4 dígitos (recomendado na validação estrita)', '2026'],
  ['G', 'Era do calendário, obrigatória apenas se o formato usar yyyy em vez de uuuu', 'CE'],
  ['MM', 'Mês de 01 a 12', '01'],
  ['dd', 'Dia do mês de 01 a 31', '15'],
  ['HH', 'Hora no relógio de 24 horas (00 a 23)', '09'],
  ['mm', 'Minutos (00 a 59)', '30'],
  ['ss', 'Segundos (00 a 59)', '00'],
  ['.SSS', 'Fração de segundo em milissegundos (de 1 a 9 dígitos S)', '.125'],
  ['XXX', 'Diferença de fuso horário (offset), como -03:00, +05:30 ou Z para UTC', '-03:00'],
  ['FHIR_DATE_TIME', 'Atalho para data e hora completas em FHIR R4 com fuso obrigatório', '2026-01-15T09:30:00-03:00'],
] as const;

type ExemploData = {
  titulo: string;
  casos: { titulo?: string; entrada: string; regra: string; saida: string; dica: string }[];
};

export const EXEMPLOS_DATA_GUIA: ExemploData[] = [
  {
    titulo: 'Data de nascimento em Patient',
    casos: [
      {
        entrada: '"15/01/1990"',
        regra: 'formatar_data(dd/MM/uuuu, uuuu-MM-dd)',
        saida: '"1990-01-15"',
        dica: 'Para converter no sentido contrário (FHIR → Legado), basta inverter a ordem dos dois formatos.',
      },
      {
        titulo: 'Padrão com vírgula ou parênteses entre aspas duplas',
        entrada: '"20240229"',
        regra: 'formatar_data(uuuuMMdd, "uuuu,MM(dd)")',
        saida: '"2024,02(29)"',
        dica: 'Envolva o argumento em aspas duplas sempre que o padrão contiver vírgula ou parênteses.',
      },
    ],
  },
  {
    titulo: 'Data e hora de coleta sem fuso',
    casos: [
      {
        entrada: '"20260115 093000"',
        regra: 'formatar_data(uuuuMMdd HHmmss, dd/MM/uuuu HH:mm:ss)',
        saida: '"15/01/2026 09:30:00"',
        dica: 'Reorganiza apenas a apresentação textual mantendo exatamente a mesma data e hora.',
      },
    ],
  },
  {
    titulo: 'Data e hora de coleta com fuso horário em Specimen',
    casos: [
      {
        titulo: 'Legado → FHIR atribuindo fuso local de origem',
        entrada: '"20260115 093000"',
        regra: 'formatar_data(uuuuMMdd HHmmss, FHIR_DATE_TIME, America/Fortaleza)',
        saida: '"2026-01-15T09:30:00-03:00"',
        dica: 'Como a entrada não informa fuso, America/Fortaleza (padrão IANA) acrescenta o offset local −03:00 exigido pelo FHIR.',
      },
      {
        titulo: 'Legado → FHIR convertendo fuso local para UTC',
        entrada: '"20260115 093000"',
        regra: 'formatar_data(uuuuMMdd HHmmss, FHIR_DATE_TIME, zonaOrigem=America/Fortaleza, zonaDestino=UTC)',
        saida: '"2026-01-15T12:30:00Z"',
        dica: 'Converte o instante de 09:30 em Fortaleza (−03:00) para o horário equivalente 12:30 em UTC (Z).',
      },
      {
        titulo: 'FHIR → Legado convertendo para o fuso local do laboratório',
        entrada: '"2026-01-15T02:30:00Z"',
        regra: 'formatar_data(FHIR_DATE_TIME, uuuuMMdd HHmmss, zonaDestino=America/Fortaleza)',
        saida: '"20260114 233000"',
        dica: 'Como o dateTime FHIR já traz o fuso Z, basta informar zonaDestino; o horário ajusta a data para 23:30 do dia anterior.',
      },
    ],
  },
];

export const VARIAVEIS_JSONATA_GUIA = [
  [
    '$valor',
    'Valor lido no caminhoOrigem da própria regra.',
    'Com caminhoOrigem "$.valueQuantity.value", $valor vale 92.4.',
  ],
  [
    '$raiz',
    'Objeto JSON completo recebido na entrada.',
    'Permite consultar outros campos do mesmo payload, como $raiz.valueQuantity.unit.',
  ],
  [
    '$',
    'Elemento atual inspecionado dentro de um filtro de lista.',
    'Em um predicado [system = "..."], avalia os campos de cada item da lista.',
  ],
] as const;

export const FORMULA_DECIMAL_REVERSA_GUIA =
  "($exists($valor) and $valor != null) ? $replace($string($valor), '.', ',') : null";

export type ExemploJsonataGuia = {
  id: string;
  titulo: string;
  contexto: string;
  caminhoOrigem: string;
  caminhoDestino: string;
  entradaJson: Record<string, unknown>;
  formula: string;
  saidaEsperada: string;
  passos: readonly string[];
};

export const EXEMPLOS_JSONATA_GUIA: readonly ExemploJsonataGuia[] = [
  {
    id: 'combinar-campos',
    titulo: 'Exemplo 1 · Combinar valor e unidade usando $valor e $raiz',
    contexto:
      'Em FHIR → Legado (Observation), junta o resultado numérico lido em caminhoOrigem com a unidade armazenada em outro campo do mesmo recurso.',
    caminhoOrigem: '$.valueQuantity.value',
    caminhoDestino: 'laudo.resultadoFormatado',
    entradaJson: {
      resourceType: 'Observation',
      status: 'final',
      valueQuantity: {
        value: 92.4,
        unit: 'mg/dL',
      },
    },
    formula: "$string($valor) & ' ' & $raiz.valueQuantity.unit",
    saidaEsperada: '"92.4 mg/dL"',
    passos: [
      'caminhoOrigem lê $.valueQuantity.value e entrega o número 92.4 em $valor.',
      '$string($valor) converte 92.4 para texto ("92.4").',
      '$raiz.valueQuantity.unit lê a unidade ("mg/dL") na raiz do payload, e o operador & concatena as partes com um espaço.',
    ],
  },
  {
    id: 'filtrar-lista',
    titulo: 'Exemplo 2 · Extrair o CPF dentro de uma lista de identificadores',
    contexto:
      'Em FHIR → Legado (Patient), localiza especificamente o CPF pelo URI do sistema da RNDS dentro de identifier, ignorando outros documentos.',
    caminhoOrigem: '$.identifier',
    caminhoDestino: 'paciente.cpf',
    entradaJson: {
      resourceType: 'Patient',
      identifier: [
        { system: 'https://hospital.example/prontuario', value: 'PRT-9081' },
        { system: 'http://rnds.saude.gov.br/fhir/r4/NamingSystem/cpf', value: '12345678901' },
      ],
      name: [{ text: 'Ana Souza' }],
    },
    formula: "$valor[system = 'http://rnds.saude.gov.br/fhir/r4/NamingSystem/cpf'][0].value",
    saidaEsperada: '"12345678901"',
    passos: [
      '$valor recebe toda a lista $.identifier do paciente.',
      "O filtro [system = '...'] mantém somente o item cujo system corresponde ao CPF na RNDS.",
      '[0].value extrai o número do primeiro item encontrado. Se a lista não tiver CPF, o retorno fica vazio e respeita a opção obrigatorio.',
    ],
  },
  {
    id: 'condicional-decimal',
    titulo: 'Exemplo 3 · Converter decimal para texto com vírgula (com proteção para campo ausente)',
    contexto:
      'Em FHIR → Legado (Observation), transforma o número JSON em texto com vírgula para sistemas legados que não aceitam ponto decimal.',
    caminhoOrigem: '$.valueQuantity.value',
    caminhoDestino: 'resultado',
    entradaJson: {
      resourceType: 'Observation',
      status: 'final',
      valueQuantity: {
        value: 92.4,
      },
    },
    formula: FORMULA_DECIMAL_REVERSA_GUIA,
    saidaEsperada: '"92,4"',
    passos: [
      'Antes de ?, $exists($valor) and $valor != null verifica se o campo veio preenchido na entrada.',
      "Entre ? e :, $replace($string($valor), '.', ',') converte 92.4 em \"92,4\".",
      'Depois de :, null indica ausência de valor caso o exame ainda esteja sem resultado numérico.',
    ],
  },
];

export const EXEMPLO_CONFIG_TRANSFORMACAO_GUIA: MapeamentoConfig = {
  mapeamentos: [
    {
      recurso: 'Patient',
      toLegado: [],
      toFHIR: [
        {
          caminhoDestino: 'resourceType',
          tipoConversao: 'CONSTANTE',
          parametroConversao: 'Patient',
          obrigatorio: true,
        },
        {
          caminhoDestino: 'identifier[0].system',
          tipoConversao: 'CONSTANTE',
          parametroConversao: 'http://rnds.saude.gov.br/fhir/r4/NamingSystem/cpf',
          obrigatorio: true,
        },
        {
          caminhoOrigem: '$.paciente.cpf',
          caminhoDestino: 'identifier[0].value',
          tipoConversao: 'TRANSFORMACAO',
          parametroConversao: 'apenas_numeros',
          obrigatorio: true,
        },
        {
          caminhoOrigem: '$.paciente.nome',
          caminhoDestino: 'name[0].text',
          tipoConversao: 'DIRETA',
          parametroConversao: null,
          obrigatorio: true,
        },
        {
          caminhoOrigem: '$.paciente.dataNascimento',
          caminhoDestino: 'birthDate',
          tipoConversao: 'TRANSFORMACAO',
          parametroConversao: 'formatar_data(dd/MM/uuuu, uuuu-MM-dd)',
          obrigatorio: false,
        },
      ],
    },
  ],
  dominios: [],
};

export const EXEMPLO_CONFIG_EXPRESSAO_GUIA: MapeamentoConfig = {
  mapeamentos: [
    {
      recurso: 'Patient',
      toLegado: [
        {
          caminhoOrigem: '$.identifier',
          caminhoDestino: 'paciente.cpf',
          tipoConversao: 'EXPRESSAO',
          parametroConversao:
            "$valor[system = 'http://rnds.saude.gov.br/fhir/r4/NamingSystem/cpf'][0].value",
          obrigatorio: true,
        },
        {
          caminhoOrigem: '$.name[0].given[0]',
          caminhoDestino: 'paciente.nomeCompleto',
          tipoConversao: 'EXPRESSAO',
          parametroConversao: "$valor & ' ' & $raiz.name[0].family",
          obrigatorio: true,
        },
      ],
      toFHIR: [],
    },
  ],
  dominios: [],
};

export const EXEMPLO_CONFIG_CONDICAO_GUIA: MapeamentoConfig = {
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
          caminhoDestino: 'code.coding[0].system',
          tipoConversao: 'CONSTANTE',
          parametroConversao: 'http://loinc.org',
          obrigatorio: true,
        },
        {
          caminhoOrigem: '$.codigoExame',
          caminhoDestino: 'code.coding[0].code',
          tipoConversao: 'DOMINIO',
          parametroConversao: 'codigos_exames',
          obrigatorio: true,
        },
        {
          caminhoOrigem: '$.situacao',
          caminhoDestino: 'status',
          tipoConversao: 'DOMINIO',
          parametroConversao: 'status_resultado',
          obrigatorio: true,
        },
        {
          caminhoOrigem: '$.resultado',
          caminhoDestino: 'valueQuantity.value',
          tipoConversao: 'TRANSFORMACAO',
          parametroConversao: 'para_decimal',
          obrigatorio: true,
          condicaoObrigatoriedade: "situacao = 'LIBERADO'",
        },
      ],
    },
  ],
  dominios: [
    {
      nome: 'codigos_exames',
      equivalencia: { 'LAB-042': '2345-7' },
    },
    {
      nome: 'status_resultado',
      equivalencia: { LIBERADO: 'final', PARCIAL: 'preliminary' },
    },
  ],
};

export const ERROS_COMUNS_GUIA = [
  [
    'CAMPO_OBRIGATORIO',
    'Um campo com obrigatorio: true (e condição verdadeira, se houver) ficou ausente, nulo ou vazio.',
    'Preencha o campo no JSON de entrada, revise caminhoOrigem ou desmarque obrigatorio quando o dado for opcional.',
  ],
  [
    'CODIGO_SEM_EQUIVALENCIA',
    'O código recebido na entrada não existe na tabela de domínio indicada pela regra.',
    'Abra a aba Domínios, confira maiúsculas/minúsculas e cadastre o par de equivalência ausente.',
  ],
  [
    'VALOR_INVALIDO',
    'O valor de entrada é incompatível com a regra (ex.: separador de milhar em para_decimal, data inexistente como 29/02/2023 ou condição que não retornou booleano).',
    'Ajuste o formato do dado de entrada, o padrão de formatar_data ou a fórmula JSONata.',
  ],
  [
    'CONFIGURACAO_INVALIDA',
    'A estrutura do mapeamento possui erro (ex.: função desconhecida, sintaxe JSONata inválida, domínio ambíguo na busca reversa ou caminho FHIR R4 inexistente).',
    'Clique em Validar para localizar a regra ou domínio afetado e corrija o parâmetro antes de salvar.',
  ],
  [
    'DESTINO_CONFLITANTE',
    'Duas regras escrevem no mesmo destino, misturam objeto e valor escalar no mesmo nó ou pulam índice em lista (como [1] sem [0]).',
    'Mantenha um único destino por campo em cada sentido e preencha listas sequencialmente a partir de [0].',
  ],
] as const;
