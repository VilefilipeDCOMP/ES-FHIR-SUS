import type { TipoConversao, TipoConversaoAvancada } from '../../types/domain';

export const ROTULOS_CONVERSAO: Record<TipoConversao | TipoConversaoAvancada, string> = {
  DIRETA: 'Copiar valor',
  DOMINIO: 'Traduzir código por tabela',
  CONSTANTE: 'Preencher valor fixo',
  TRANSFORMACAO: 'Converter ou formatar valor',
  EXPRESSAO: 'Aplicar fórmula JSONata',
};
