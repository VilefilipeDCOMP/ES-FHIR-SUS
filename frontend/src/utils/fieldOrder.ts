import type { RegraCampo, SentidoTipo } from '../types/domain';

export function caminhoLegadoDaRegra(regra: RegraCampo, sentido: SentidoTipo): string | undefined {
  if (sentido === 'FHIR_PARA_LEGADO') return regra.caminhoDestino;
  return regra.caminhoOrigem?.startsWith('$.') ? regra.caminhoOrigem.slice(2) : undefined;
}

export function ordenarRegrasPelosCampos(
  regras: RegraCampo[],
  sentido: SentidoTipo,
  caminhos: string[]
): RegraCampo[] {
  const posicoes = new Map(caminhos.map((caminho, indice) => [caminho, indice]));
  const posicaoDaRegra = (regra: RegraCampo) => {
    const caminho = caminhoLegadoDaRegra(regra, sentido);
    return caminho === undefined ? undefined : posicoes.get(caminho);
  };
  const ordenaveis = regras.flatMap((regra) => {
    const posicao = posicaoDaRegra(regra);
    return posicao === undefined ? [] : [{ regra, posicao }];
  }).sort((a, b) => a.posicao - b.posicao);

  // Regras sem campo legado na coluna mantêm seus lugares.
  let indice = 0;
  return regras.map((regra) => posicaoDaRegra(regra) === undefined ? regra : ordenaveis[indice++]!.regra);
}

export function trocarPosicaoDosCampos<T extends { caminho: string }>(
  campos: T[],
  caminho: string,
  caminhoVizinho: string
): T[] {
  const origem = campos.findIndex((campo) => campo.caminho === caminho);
  const destino = campos.findIndex((campo) => campo.caminho === caminhoVizinho);
  if (origem < 0 || destino < 0 || origem === destino) return campos;

  const ordenados = [...campos];
  [ordenados[origem], ordenados[destino]] = [ordenados[destino]!, ordenados[origem]!];
  return ordenados;
}
