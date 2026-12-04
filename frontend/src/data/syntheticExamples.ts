import mapeamentoMvp from '../../../fhirsus/src/main/resources/mapeamento-mvp-sintetico.json';
import exemplosMvp from '../../../fhirsus/src/main/resources/exemplos-mapeamento-mvp.json';
import { FHIR_CATALOG } from './fhirCatalog';
import type { RecursoFhir } from '../types/domain';
import { validarConfiguracaoDesconhecida } from '../utils/configSchema';

const validacao = validarConfiguracaoDesconhecida(mapeamentoMvp, FHIR_CATALOG);
if (!validacao.ok || !validacao.config) {
  throw new Error('O mapeamento sintético do MVP é inválido.');
}

export const CONFIG_INICIAL_SINTETICA = validacao.config;

export const EXEMPLOS_SINTETICOS = exemplosMvp satisfies Record<
  RecursoFhir,
  { fhir: Record<string, unknown>; legado: Record<string, unknown> }
>;
