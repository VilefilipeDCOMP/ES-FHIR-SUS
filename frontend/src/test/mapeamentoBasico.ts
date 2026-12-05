import { MAPEAMENTO_OBSERVATION_GUIA } from '../data/mappingGuideObservation';
import type { MapeamentoConfig } from '../types/domain';

export const MAPEAMENTO_BASICO_TESTE: MapeamentoConfig = {
  mapeamentos: [
    {
      recurso: 'ServiceRequest',
      toLegado: [
        {
          caminhoOrigem: '$.identifier[0].value', caminhoDestino: 'numeroPedido',
          tipoConversao: 'DIRETA', parametroConversao: null, obrigatorio: true,
        },
        {
          caminhoOrigem: '$.code.coding[0].code', caminhoDestino: 'codigoExame',
          tipoConversao: 'DOMINIO', parametroConversao: 'exames_pedido_teste', obrigatorio: true,
        },
        {
          caminhoDestino: 'origem', tipoConversao: 'CONSTANTE',
          parametroConversao: 'CLINICA_DEMO', obrigatorio: true,
        },
      ],
      toFHIR: [],
    },
    ...MAPEAMENTO_OBSERVATION_GUIA.mapeamentos,
  ],
  dominios: [
    { nome: 'exames_pedido_teste', equivalencia: { '2345-7': 'LAB-042' } },
    ...MAPEAMENTO_OBSERVATION_GUIA.dominios,
  ],
};
