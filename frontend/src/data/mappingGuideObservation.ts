import type { DominioValores, MapeamentoConfig, RegraCampo } from '../types/domain';
import { criarTabelaInversa } from '../utils/mappingValidation';

const exames: DominioValores = {
  nome: 'codigos_exames',
  equivalencia: { 'LAB-042': '2345-7', 'LAB-043': '2093-3' },
};
const status: DominioValores = {
  nome: 'status_resultado',
  equivalencia: { LIBERADO: 'final', RETIFICADO: 'corrected' },
};
const examesInversos = criarTabelaInversa(exames).tabelaInversa;
const statusInverso = criarTabelaInversa(status).tabelaInversa;

const constante = (caminhoDestino: string, parametroConversao: string): RegraCampo =>
  ({ caminhoDestino, parametroConversao, tipoConversao: 'CONSTANTE', obrigatorio: true });

function converterCampo(
  caminhoOrigem: string, caminhoDestino: string, dominio: string | null, obrigatorio = true
): RegraCampo {
  const caminhos = { caminhoOrigem, caminhoDestino, obrigatorio };
  return dominio === null
    ? { ...caminhos, parametroConversao: null, tipoConversao: 'DIRETA' }
    : { ...caminhos, parametroConversao: dominio, tipoConversao: 'DOMINIO' };
}

export const MAPEAMENTO_OBSERVATION_GUIA: MapeamentoConfig = {
  mapeamentos: [{
    recurso: 'Observation',
    toFHIR: [
      constante('resourceType', 'Observation'),
      constante('code.coding[0].system', 'http://loinc.org'),
      converterCampo('$.codigoExame', 'code.coding[0].code', exames.nome),
      converterCampo('$.situacao', 'status', status.nome),
      converterCampo('$.resultado', 'valueQuantity.value', null),
      converterCampo('$.unidade', 'valueQuantity.unit', null, false),
    ],
    toLegado: [
      converterCampo('$.code.coding[0].code', 'codigoExame', examesInversos.nome),
      converterCampo('$.status', 'situacao', statusInverso.nome),
      converterCampo('$.valueQuantity.value', 'resultado', null),
      converterCampo('$.valueQuantity.unit', 'unidade', null, false),
    ],
  }],
  dominios: [exames, status, examesInversos, statusInverso],
};

export const OBSERVATION_LEGADO_GUIA = {
  codigoExame: 'LAB-042', situacao: 'LIBERADO', resultado: 92.4, unidade: 'mg/dL',
};

export const OBSERVATION_FHIR_GUIA = {
  resourceType: 'Observation',
  status: 'final',
  code: { coding: [{ system: 'http://loinc.org', code: '2345-7' }] },
  valueQuantity: { value: 92.4, unit: 'mg/dL' },
};
