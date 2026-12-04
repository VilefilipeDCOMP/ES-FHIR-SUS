import type { MapeamentoConfig, RecursoFhir } from '../types/domain';

/** Payloads sintéticos alinhados a fhirsus/src/main/resources/mapeamento-p3-sintetico.json. */
export const EXEMPLO_LEGADO_SINTETICO: Record<string, unknown> = {
  numeroPedido: 'PED-001',
  codigoExame: 'LAB-042',
  origem: 'CLINICA_DEMO',
  situacao: 'LIBERADO',
  resultado: 92.4,
  paciente: {
    nome: 'PACIENTE SINTETICO EXEMPLO',
    sexo: 'M',
  },
};

export const EXEMPLOS_FHIR_SINTETICOS: Record<RecursoFhir, Record<string, unknown>> = {
  ServiceRequest: {
    resourceType: 'ServiceRequest',
    identifier: [
      {
        system: 'https://clinica.example/identificadores/pedidos',
        value: 'PED-001',
      },
    ],
    status: 'active',
    intent: 'order',
    code: {
      coding: [
        {
          system: 'https://clinica.example/codigos/exames',
          code: 'EXAME-001',
        },
      ],
      text: 'Glicose serica',
    },
    subject: {
      reference: 'urn:uuid:54814e57-6be4-4469-a052-7ce6aef6a1f2',
      display: 'PACIENTE SINTETICO EXEMPLO',
    },
  },
  Observation: {
    resourceType: 'Observation',
    status: 'final',
    code: {
      coding: [
        {
          system: 'https://clinica.example/codigos/exames',
          code: 'EXAME-001',
        },
      ],
      text: 'Glicose',
    },
    valueQuantity: { value: 92.4, unit: 'mg/dL' },
  },
  DiagnosticReport: {
    resourceType: 'DiagnosticReport',
    status: 'final',
    code: {
      coding: [{ system: 'http://loinc.org', code: '24323-8' }],
      text: 'Painel Glicemia',
    },
    subject: { reference: 'Patient/DEMO-0001' },
    conclusion: 'Laudo sintetico de demonstracao.',
  },
  Patient: {
    resourceType: 'Patient',
    identifier: [{ value: 'PAC-001' }],
    name: [{ text: 'PACIENTE SINTETICO EXEMPLO' }],
    gender: 'male',
    birthDate: '1990-01-15',
  },
  Practitioner: {
    resourceType: 'Practitioner',
    id: 'prof-001',
    identifier: [{ value: 'PROF-001' }],
    name: [{ text: 'Profissional Exemplo' }],
  },
  PractitionerRole: {
    resourceType: 'PractitionerRole',
    practitioner: { reference: 'Practitioner/prof-001' },
    organization: { reference: 'Organization/org-001' },
    code: [{
      coding: [{ system: 'http://terminology.hl7.org/CodeSystem/practitioner-role', code: 'doctor' }],
      text: 'Médico',
    }],
  },
  Organization: {
    resourceType: 'Organization',
    id: 'org-001',
    identifier: [{ value: 'ORG-001' }],
    name: 'Clínica Exemplo',
  },
  Specimen: {
    resourceType: 'Specimen',
    identifier: [{ value: 'AM-001' }],
    status: 'available',
    type: {
      coding: [{ system: 'http://terminology.hl7.org/CodeSystem/v2-0487', code: 'SER' }],
      text: 'Soro',
    },
    subject: { reference: 'Patient/pac-001' },
    collection: { collectedDateTime: '2026-01-15T09:30:00-03:00' },
  },
};

/**
 * Configuração sintética alinhada ao recurso mapeamento-p3-sintetico.json do backend.
 */
export const CONFIG_INICIAL_SINTETICA: MapeamentoConfig = {
  mapeamentos: [
    {
      recurso: 'ServiceRequest',
      toLegado: [
        {
          caminhoOrigem: '$.identifier[0].value',
          caminhoDestino: 'numeroPedido',
          tipoConversao: 'DIRETA',
          parametroConversao: null,
          obrigatorio: true,
        },
        {
          caminhoOrigem: '$.code.coding[0].code',
          caminhoDestino: 'codigoExame',
          tipoConversao: 'DOMINIO',
          parametroConversao: 'exames_clinica_para_lab',
          obrigatorio: true,
        },
        {
          caminhoDestino: 'origem',
          tipoConversao: 'CONSTANTE',
          parametroConversao: 'CLINICA_DEMO',
          obrigatorio: true,
        },
      ],
      toFHIR: [],
    },
    {
      recurso: 'Observation',
      toLegado: [
        {
          caminhoOrigem: '$.code.coding[0].code',
          caminhoDestino: 'codigoExame',
          tipoConversao: 'DOMINIO',
          parametroConversao: 'exames_clinica_para_lab',
          obrigatorio: true,
        },
      ],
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
          parametroConversao: 'https://clinica.example/codigos/exames',
          obrigatorio: true,
        },
        {
          caminhoOrigem: '$.codigoExame',
          caminhoDestino: 'code.coding[0].code',
          tipoConversao: 'DOMINIO',
          parametroConversao: 'exames_lab_para_clinica',
          obrigatorio: true,
        },
        {
          caminhoOrigem: '$.situacao',
          caminhoDestino: 'status',
          tipoConversao: 'DOMINIO',
          parametroConversao: 'status_lab_para_fhir',
          obrigatorio: true,
        },
        {
          caminhoOrigem: '$.resultado',
          caminhoDestino: 'valueQuantity.value',
          tipoConversao: 'DIRETA',
          parametroConversao: null,
          obrigatorio: false,
        },
      ],
    },
    {
      recurso: 'DiagnosticReport',
      toLegado: [],
      toFHIR: [
        {
          caminhoDestino: 'resourceType',
          tipoConversao: 'CONSTANTE',
          parametroConversao: 'DiagnosticReport',
          obrigatorio: true,
        },
        {
          caminhoOrigem: '$.numero_protocolo_lab',
          caminhoDestino: 'identifier[0].value',
          tipoConversao: 'DIRETA',
          parametroConversao: null,
          obrigatorio: false,
        },
        {
          caminhoOrigem: '$.status_execucao',
          caminhoDestino: 'status',
          tipoConversao: 'DOMINIO',
          parametroConversao: 'status_laudo',
          obrigatorio: true,
        },
        {
          caminhoDestino: 'code.coding[0].system',
          tipoConversao: 'CONSTANTE',
          parametroConversao: 'https://clinica.example/codigos/laudos',
          obrigatorio: true,
        },
        {
          caminhoDestino: 'code.coding[0].code',
          tipoConversao: 'CONSTANTE',
          parametroConversao: 'LAUDO-PADRAO-P3',
          obrigatorio: true,
        },
        {
          caminhoDestino: 'code.coding[0].display',
          tipoConversao: 'CONSTANTE',
          parametroConversao: 'Relatório de Resultados Laboratoriais P3',
          obrigatorio: true,
        },
      ],
    },
  ],
  dominios: [
    {
      nome: 'status_laudo',
      equivalencia: { CONCLUIDO: 'final' },
    },
    {
      nome: 'exames_clinica_para_lab',
      equivalencia: {
        'EXAME-001': 'LAB-042',
        'GLICEMIA-01': 'LAB-042',
        'GLICOSE-01': 'LAB-042',
        'LAB-042': 'LAB-042',
      },
    },
    {
      nome: 'exames_lab_para_clinica',
      equivalencia: {
        'LAB-042': 'EXAME-001',
        'EXAME-001': 'EXAME-001',
        'GLICEMIA-01': 'EXAME-001',
        'GLICOSE-01': 'EXAME-001',
        GLICOSE: 'GLICOSE',
        'COLESTEROL-TOTAL': 'COLESTEROL-TOTAL',
        HDL: 'HDL',
      },
    },
    {
      nome: 'status_lab_para_fhir',
      equivalencia: {
        LIBERADO: 'final',
        FINAL: 'final',
      },
    },
  ],
};
