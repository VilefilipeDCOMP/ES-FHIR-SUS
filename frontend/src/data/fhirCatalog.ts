import type { RecursoFhir } from '../types/domain';
import type { CampoFhirSpec } from '../types/ui';

export interface RequisitoObrigatorioFhir {
  rotulo: string;
  caminhosAceitos: readonly [string, ...string[]];
  objetosAceitos?: readonly string[];
}

export type CatalogoFhir = Record<RecursoFhir, {
  campos: CampoFhirSpec[];
  requisitos: readonly RequisitoObrigatorioFhir[];
}>;

function campo(caminho: string, descricao: string, tipo: string): CampoFhirSpec {
  return { caminho, descricao, tipo };
}

const tipoRecurso = campo('resourceType', 'Tipo do recurso FHIR', 'code');
const tipoObrigatorio: RequisitoObrigatorioFhir = { rotulo: 'Tipo do recurso', caminhosAceitos: ['resourceType'] };
const identificadorObrigatorio: RequisitoObrigatorioFhir = {
  rotulo: 'Identificador',
  caminhosAceitos: ['identifier[0].value'],
  objetosAceitos: ['identifier', 'identifier[0]'],
};
const nomeCompletoObrigatorio: RequisitoObrigatorioFhir = {
  rotulo: 'Nome completo',
  caminhosAceitos: ['name[0].text'],
  objetosAceitos: ['name', 'name[0]'],
};
const codigoObrigatorio: RequisitoObrigatorioFhir = {
  rotulo: 'Código ou descrição',
  caminhosAceitos: ['code.coding[0].code', 'code.text'],
  objetosAceitos: ['code', 'code.coding', 'code.coding[0]'],
};


/**
 * normaliza um caminho FHIR (seja origem JSONPath "$.code.coding[0].code",
 * destino Dot Notation "code.coding[0].code" ou prefixado "ServiceRequest.code.coding.code")
 * para o formato canônico do catálogo relativo ao recurso.
 */
export function normalizarCaminhoFhirParaCatalogo(
  recurso: string,
  caminhoBruto: string | undefined
): string {
  if (!caminhoBruto) return '';
  let limpo = caminhoBruto.trim();
  if (limpo.startsWith('$.')) {
    limpo = limpo.slice(2);
  } else if (limpo === '$') {
    return '$';
  }
  if (limpo.startsWith(`${recurso}.`)) {
    limpo = limpo.slice(recurso.length + 1);
  }
  return limpo;
}

/**
 * Caminhos sugeridos e requisitos de mapeamento de saída, conforme as fixtures do MVP.
 * A obrigatoriedade de valor durante a conversão continua na própria regra.
 * Um sistema de códigos ou identificadores, sozinho, não satisfaz o elemento.
 */
export const FHIR_CATALOG: CatalogoFhir = {
  ServiceRequest: {
    campos: [
      tipoRecurso,
      campo('identifier[0].value', 'Identificador do pedido', 'string'),
      campo('status', 'Situação do pedido', 'code'),
      campo('intent', 'Intenção do pedido', 'code'),
      campo('code.coding[0].system', 'Sistema de codificação do exame', 'uri'),
      campo('code.coding[0].code', 'Código do exame solicitado', 'code'),
      campo('code.text', 'Descrição do exame solicitado', 'string'),
      campo('subject.reference', 'Referência ao paciente', 'string'),
      campo('subject.display', 'Descrição do paciente', 'string'),
      campo('authoredOn', 'Data e hora de emissão do pedido', 'dateTime'),
      campo('identifier[0].system', 'Sistema do identificador do pedido', 'uri'),
    ],
    requisitos: [
      tipoObrigatorio, identificadorObrigatorio,
      { rotulo: 'Situação do pedido', caminhosAceitos: ['status'] },
      { rotulo: 'Intenção do pedido', caminhosAceitos: ['intent'] },
      codigoObrigatorio,
      { rotulo: 'Paciente', caminhosAceitos: ['subject.reference', 'subject.display'], objetosAceitos: ['subject'] },
    ],
  },
  Observation: {
    campos: [
      tipoRecurso,
      campo('status', 'Situação da observação', 'code'),
      campo('code.coding[0].system', 'Sistema de codificação do exame', 'uri'),
      campo('code.coding[0].code', 'Código do exame ou analito', 'code'),
      campo('code.text', 'Descrição do exame ou analito', 'string'),
      campo('valueQuantity.value', 'Valor numérico do resultado', 'decimal'),
      campo('valueQuantity.unit', 'Unidade do resultado', 'string'),
    ],
    requisitos: [
      tipoObrigatorio, { rotulo: 'Situação da observação', caminhosAceitos: ['status'] }, codigoObrigatorio,
      { rotulo: 'Valor do resultado', caminhosAceitos: ['valueQuantity.value'], objetosAceitos: ['valueQuantity'] },
    ],
  },
  DiagnosticReport: {
    campos: [
      tipoRecurso,
      campo('status', 'Situação do laudo', 'code'),
      campo('code.coding[0].code', 'Código do painel diagnóstico', 'code'),
      campo('code.coding[0].display', 'Descrição do código do painel', 'string'),
      campo('code.text', 'Nome do painel diagnóstico', 'string'),
      campo('subject.reference', 'Referência ao paciente', 'string'),
      campo('conclusion', 'Conclusão do laudo', 'string'),
      campo('identifier[0].value', 'Identificador do laudo', 'string'),
      campo('code.coding[0].system', 'Sistema de codificação do painel', 'uri'),
    ],
    requisitos: [
      tipoObrigatorio, identificadorObrigatorio,
      { rotulo: 'Situação do laudo', caminhosAceitos: ['status'] }, codigoObrigatorio,
    ],
  },
  Patient: {
    campos: [
      tipoRecurso,
      campo('identifier[0].value', 'Identificador do paciente', 'string'),
      campo('name[0].text', 'Nome completo do paciente', 'string'),
      campo('gender', 'Sexo administrativo', 'code'),
      campo('birthDate', 'Data de nascimento', 'date'),
      campo('active', 'Indica se o registro está ativo', 'boolean'),
      campo('id', 'Identificador lógico do paciente', 'id'),
    ],
    requisitos: [tipoObrigatorio, identificadorObrigatorio, nomeCompletoObrigatorio],
  },
  Specimen: {
    campos: [
      tipoRecurso,
      campo('identifier[0].value', 'Identificador da amostra', 'string'),
      campo('status', 'Situação da amostra', 'code'),
      campo('type.coding[0].system', 'Sistema de codificação do tipo de amostra', 'uri'),
      campo('type.coding[0].code', 'Código do tipo de amostra', 'code'),
      campo('type.text', 'Descrição do tipo de amostra', 'string'),
      campo('subject.reference', 'Referência ao paciente ou à origem da amostra', 'string'),
      campo('collection.collectedDateTime', 'Data e hora da coleta', 'dateTime'),
    ],
    requisitos: [
      tipoObrigatorio, identificadorObrigatorio,
      { rotulo: 'Situação da amostra', caminhosAceitos: ['status'] },
      {
        rotulo: 'Tipo de amostra',
        caminhosAceitos: ['type.coding[0].code', 'type.text'],
        objetosAceitos: ['type', 'type.coding', 'type.coding[0]'],
      },
    ],
  },
  Practitioner: {
    campos: [
      tipoRecurso,
      campo('id', 'Identificador lógico do profissional', 'id'),
      campo('identifier[0].value', 'Identificador do profissional', 'string'),
      campo('name[0].text', 'Nome completo do profissional', 'string'),
    ],
    requisitos: [tipoObrigatorio, identificadorObrigatorio, nomeCompletoObrigatorio],
  },
  PractitionerRole: {
    campos: [
      tipoRecurso,
      campo('practitioner.reference', 'Referência ao profissional', 'string'),
      campo('organization.reference', 'Referência à organização', 'string'),
      campo('code[0].coding[0].system', 'Sistema de codificação da função', 'uri'),
      campo('code[0].coding[0].code', 'Código da função profissional', 'code'),
      campo('code[0].text', 'Descrição da função profissional', 'string'),
    ],
    requisitos: [
      tipoObrigatorio,
      { rotulo: 'Profissional', caminhosAceitos: ['practitioner.reference'], objetosAceitos: ['practitioner'] },
      { rotulo: 'Organização', caminhosAceitos: ['organization.reference'], objetosAceitos: ['organization'] },
      {
        rotulo: 'Função profissional',
        caminhosAceitos: ['code[0].coding[0].code', 'code[0].text'],
        objetosAceitos: ['code', 'code[0]', 'code[0].coding', 'code[0].coding[0]'],
      },
    ],
  },
  Organization: {
    campos: [
      tipoRecurso,
      campo('id', 'Identificador lógico da organização', 'id'),
      campo('identifier[0].value', 'Identificador da organização', 'string'),
      campo('name', 'Nome da organização', 'string'),
    ],
    requisitos: [
      tipoObrigatorio, identificadorObrigatorio, { rotulo: 'Nome da organização', caminhosAceitos: ['name'] },
    ],
  },
};
