import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  DominioValores,
  MapeamentoConfig,
  RecursoFhir,
  RegraCampo,
  SentidoTipo,
} from '../types/domain';
import type {
  CampoLegado,
  ContextoTesteKey,
  ErroValidacao,
  EstadoConexaoApi,
  ResultadoAcaoLocal,
  ResultadoOperacao,
} from '../types/ui';
import type { CatalogoFhir } from '../data/fhirCatalog';
import { CONFIG_INICIAL_SINTETICA } from '../data/syntheticExamples';
import {
  MAPEAMENTO_OBSERVATION_GUIA, OBSERVATION_FHIR_GUIA, OBSERVATION_LEGADO_GUIA,
} from '../data/mappingGuideObservation';
import { extrairCamposSimples } from '../utils/jsonIngest';
import { AcessoNegadoError, NaoAutenticadoError } from '../services/authApi';
import { SemConfigAtivaError, type MappingGateway } from '../services/mappingGateway';
import { validarConfiguracaoDesconhecida } from '../utils/configSchema';
import {
  sintaxeJsonataValida,
  validarParametroTransformacao,
} from '../utils/validarMapeamentoPorSentido';
import { caminhoLegadoDaRegra, ordenarRegrasPelosCampos, trocarPosicaoDosCampos } from '../utils/fieldOrder';
import {
  analisarCaminhoDestino,
  analisarCaminhoOrigem,
  avaliarPendenciasRecurso,
  criarTabelaInversa,
  listarReferenciasDominio,
  obterRegrasDoSentido,
  renomearDominioNaConfig,
  serializarConfigParaContrato,
  serializarRegraParaContrato,
  validarDestinosDoSentido,
} from '../utils/mappingValidation';

const CONFIG_VAZIA: MapeamentoConfig = { mapeamentos: [], dominios: [] };

function coletarPendenciasObrigatoriasFhir(
  config: MapeamentoConfig,
  catalogoFhir: CatalogoFhir
): ErroValidacao[] {
  const recursosComSaidaFhir = new Set(
    config.mapeamentos
      .filter((mapeamento) => mapeamento.toFHIR.length > 0)
      .map(({ recurso }) => recurso)
  );
  return [...recursosComSaidaFhir].flatMap((recurso) =>
    avaliarPendenciasRecurso(
      config,
      recurso,
      'LEGADO_PARA_FHIR',
      catalogoFhir[recurso].requisitos
    ).avisosUx.map((aviso): ErroValidacao => ({ ...aviso, severidade: 'ERRO' }))
  );
}

function converterOrigemParaDestinoInverso(caminhoOrigem: string): string {
  const limpo = caminhoOrigem.trim();
  if (limpo.startsWith('$.')) return limpo.slice(2);
  if (limpo === '$') return '';
  return limpo;
}

function converterDestinoParaOrigemInversa(caminhoDestino: string): string {
  const limpo = caminhoDestino.trim();
  if (!limpo) return '$';
  if (limpo.startsWith('$')) return limpo;
  return `$.${limpo}`;
}

export function useMappingWorkspace(
  gateway: MappingGateway,
  catalogoFhir: CatalogoFhir
) {
  const [activeConfig, setActiveConfig] = useState<MapeamentoConfig>(CONFIG_VAZIA);
  const [draftConfig, setDraftConfig] = useState<MapeamentoConfig>(CONFIG_VAZIA);
  const [estadoConexao, setEstadoConexao] = useState<EstadoConexaoApi>('SINCRONIZADO');
  const [editorDesatualizado, setEditorDesatualizado] = useState(false);

  const [recursoAtual, setRecursoAtual] = useState<RecursoFhir>('ServiceRequest');
  const [sentidoAtual, setSentidoAtual] = useState<SentidoTipo>('LEGADO_PARA_FHIR');
  const [recursoPendenteTroca, setRecursoPendenteTroca] = useState<RecursoFhir | null>(null);

  const [camposLegadoPorRecurso, setCamposLegadoPorRecurso] = useState<
    Partial<Record<RecursoFhir, CampoLegado[]>>
  >({});
  const [ordemLegadoPorContexto, setOrdemLegadoPorContexto] = useState<
    Partial<Record<ContextoTesteKey, string[]>>
  >({});
  const [exemplosTeste, setExemplosTeste] = useState<
    Partial<Record<ContextoTesteKey, Record<string, unknown>>>
  >({});

  const [resultadoOperacao, setResultadoOperacao] = useState<
    (ResultadoOperacao & { contexto?: ContextoTesteKey }) | null
  >(null);
  const [carregando, setCarregando] = useState(false);

  const chaveContexto: ContextoTesteKey = `${recursoAtual}:${sentidoAtual}`;
  const camposLegadoAtuais = useMemo(() => {
    const campos = new Map(
      (camposLegadoPorRecurso[recursoAtual] ?? []).map((campo) => [campo.caminho, campo])
    );
    const caminhosDasRegras = obterRegrasDoSentido(draftConfig, recursoAtual, sentidoAtual)
      .map((regra) => caminhoLegadoDaRegra(regra, sentidoAtual))
      .filter((caminho): caminho is string => caminho !== undefined);
    for (const caminho of caminhosDasRegras) {
      if (!campos.has(caminho)) campos.set(caminho, { caminho, valorExemplo: '' });
    }
    const caminhos = new Set([
      ...(ordemLegadoPorContexto[chaveContexto] ?? []),
      ...caminhosDasRegras,
      ...campos.keys(),
    ]);
    return Array.from(caminhos).flatMap((caminho) => {
      const campo = campos.get(caminho);
      return campo ? [campo] : [];
    });
  }, [camposLegadoPorRecurso, chaveContexto, draftConfig, ordemLegadoPorContexto, recursoAtual, sentidoAtual]);
  const exemploTesteAtual = exemplosTeste[chaveContexto] ?? null;

  useEffect(() => {
    let montado = true;
    setCarregando(true);
    gateway
      .buscarConfiguracaoAtiva()
      .then((cfg) => {
        if (!montado) return;
        const canonica = serializarConfigParaContrato(cfg);
        setActiveConfig(structuredClone(canonica));
        setDraftConfig(structuredClone(canonica));
        setEstadoConexao('SINCRONIZADO');
        setEditorDesatualizado(false);
        const primeiroRecurso = canonica.mapeamentos[0];
        if (primeiroRecurso) {
          setRecursoAtual(primeiroRecurso.recurso);
          if (primeiroRecurso.toFHIR.length === 0 && primeiroRecurso.toLegado.length > 0) {
            setSentidoAtual('FHIR_PARA_LEGADO');
          }
        }
      })
      .catch((err: unknown) => {
        if (!montado) return;
        const rascunhoPadrao = serializarConfigParaContrato(CONFIG_INICIAL_SINTETICA);
        const primeiroRecurso = rascunhoPadrao.mapeamentos[0];
        if (primeiroRecurso) {
          setRecursoAtual(primeiroRecurso.recurso);
          if (primeiroRecurso.toFHIR.length === 0 && primeiroRecurso.toLegado.length > 0) {
            setSentidoAtual('FHIR_PARA_LEGADO');
          }
        }
        if (err instanceof NaoAutenticadoError) {
          return;
        }
        if (err instanceof AcessoNegadoError) {
          setEstadoConexao('ERRO_CONSULTA');
          setActiveConfig(CONFIG_VAZIA);
          setDraftConfig(structuredClone(rascunhoPadrao));
          setResultadoOperacao({
            acao: 'VALIDAR',
            sucesso: false,
            timestamp: new Date().toISOString(),
            mensagemResumo: 'Acesso negado pelo servidor ao consultar a configuração ativa.',
            erros: [
              {
                local: 'Acesso negado (HTTP 403)',
                motivo: err.message,
                severidade: 'ERRO',
              },
            ],
            avisos: [],
          });
          return;
        }
        if (err instanceof SemConfigAtivaError) {
          setEstadoConexao('SEM_CONFIG_ATIVA');
          setActiveConfig(CONFIG_VAZIA);
          setDraftConfig(structuredClone(rascunhoPadrao));
          return;
        }
        setEstadoConexao('ERRO_CONSULTA');
        setActiveConfig(CONFIG_VAZIA);
        setDraftConfig(structuredClone(rascunhoPadrao));
        setResultadoOperacao({
          acao: 'VALIDAR',
          sucesso: false,
          timestamp: new Date().toISOString(),
          mensagemResumo:
            'Não foi possível carregar a configuração ativa do servidor. Exibindo rascunho sintético local.',
          erros: [
            {
              local: 'API /api/config/ativa',
              motivo: 'Falha de comunicação ao inicializar a interface (verifique se o backend está ativo na porta 8080).',
              severidade: 'ERRO',
            },
          ],
          avisos: [],
        });
      })
      .finally(() => {
        if (montado) setCarregando(false);
      });
    return () => {
      montado = false;
    };
  }, [gateway]);

  const baselineConfig = useMemo(
    () =>
      estadoConexao === 'SINCRONIZADO'
        ? activeConfig
        : serializarConfigParaContrato(CONFIG_INICIAL_SINTETICA),
    [activeConfig, estadoConexao]
  );

  const isDirty = useMemo(
    () =>
      JSON.stringify(serializarConfigParaContrato(baselineConfig)) !==
      JSON.stringify(serializarConfigParaContrato(draftConfig)),
    [baselineConfig, draftConfig]
  );

  const registrarMoldeLegado = useCallback(
    (campos: CampoLegado[], objetoBruto: Record<string, unknown>) => {
      setCamposLegadoPorRecurso((prev) => {
        const importados = new Map(campos.map((campo) => [campo.caminho, campo]));
        const existentes = (prev[recursoAtual] ?? []).flatMap((campo) => {
          const importado = importados.get(campo.caminho);
          if (!importado) return campo.manual ? [campo] : [];
          importados.delete(campo.caminho);
          return [{ ...importado, manual: campo.manual }];
        });
        return { ...prev, [recursoAtual]: [...existentes, ...importados.values()] };
      });
      setExemplosTeste((prev) => ({
        ...prev,
        [`${recursoAtual}:LEGADO_PARA_FHIR`]: objetoBruto,
      }));
    },
    [recursoAtual]
  );

  const registrarExemploFhirTeste = useCallback(
    (objetoFhir: Record<string, unknown>) => {
      setExemplosTeste((prev) => ({
        ...prev,
        [`${recursoAtual}:FHIR_PARA_LEGADO`]: objetoFhir,
      }));
    },
    [recursoAtual]
  );

  const adicionarCampoLegado = (campo: CampoLegado): ResultadoAcaoLocal => {
    const caminho = campo.caminho.trim();
    const analise = analisarCaminhoDestino(caminho);
    if (!analise.ok) return { ok: false, erro: analise.erro ?? 'Caminho inválido.' };
    if (camposLegadoAtuais.some((item) => item.caminho === caminho)) {
      return { ok: false, erro: 'Já existe um campo legado com esse caminho.' };
    }

    setCamposLegadoPorRecurso((prev) => ({
      ...prev,
      [recursoAtual]: [
        ...(prev[recursoAtual] ?? []),
        { ...campo, caminho, caminhoJsonPath: `$.${caminho}`, manual: true },
      ],
    }));
    return { ok: true };
  };

  const moverCampoLegado = (caminho: string, caminhoVizinho: string) => {
    const campos = trocarPosicaoDosCampos(camposLegadoAtuais, caminho, caminhoVizinho);
    if (campos === camposLegadoAtuais) return;
    const ordem = campos.map((campo) => campo.caminho);
    const lista = sentidoAtual === 'LEGADO_PARA_FHIR' ? 'toFHIR' : 'toLegado';

    setOrdemLegadoPorContexto((prev) => ({ ...prev, [chaveContexto]: ordem }));
    setDraftConfig((prev) => ({
      ...prev,
      mapeamentos: prev.mapeamentos.map((mapeamento) => mapeamento.recurso === recursoAtual
        ? { ...mapeamento, [lista]: ordenarRegrasPelosCampos(mapeamento[lista], sentidoAtual, ordem) }
        : mapeamento),
    }));
  };

  /**
   * Seção 6 do guia: mantém as alterações do rascunho ao trocar de recurso ou direção.
   * Caso o usuário deseje descartar explicitamente ao trocar, o diálogo de descarte continua disponível.
   */
  const selecionarRecursoPreservandoRascunho = useCallback(
    (novoRecurso: RecursoFhir) => {
      if (novoRecurso === recursoAtual) return;
      setRecursoAtual(novoRecurso);
      setResultadoOperacao((anterior) => anterior?.contexto ? null : anterior);
    },
    [recursoAtual]
  );

  const selecionarSentido = (novoSentido: SentidoTipo) => {
    if (novoSentido === sentidoAtual) return;
    setSentidoAtual(novoSentido);
    setResultadoOperacao((anterior) => anterior?.contexto ? null : anterior);
  };

  const solicitarTrocaRecurso = useCallback(
    (novoRecurso: RecursoFhir, exigirConfirmacaoSeSujo = false) => {
      if (novoRecurso === recursoAtual) return;
      if (exigirConfirmacaoSeSujo && isDirty) {
        setRecursoPendenteTroca(novoRecurso);
      } else {
        setRecursoAtual(novoRecurso);
      }
    },
    [isDirty, recursoAtual]
  );

  const confirmarTrocaDescartandoRascunho = useCallback(() => {
    if (!recursoPendenteTroca) return;
    setDraftConfig(structuredClone(baselineConfig));
    setOrdemLegadoPorContexto({});
    setRecursoAtual(recursoPendenteTroca);
    setRecursoPendenteTroca(null);
    setResultadoOperacao(null);
  }, [baselineConfig, recursoPendenteTroca]);

  const cancelarTrocaRecurso = useCallback(() => {
    setRecursoPendenteTroca(null);
  }, []);

  const navegarParaContexto = useCallback(
    (recurso: RecursoFhir, sentido: SentidoTipo) => {
      setRecursoAtual(recurso);
      setSentidoAtual(sentido);
    },
    []
  );

  const salvarRegraNoRascunho = useCallback(
    (params: {
      regra: RegraCampo;
      caminhoDestinoOriginal?: string;
      tabela?: DominioValores;
      nomeDominioAnterior?: string;
      aplicarInversa: boolean;
    }): ResultadoAcaoLocal => {
      const regraNormalizada = serializarRegraParaContrato(params.regra);

      const analiseDest = analisarCaminhoDestino(regraNormalizada.caminhoDestino);
      if (!analiseDest.ok) {
        return {
          ok: false,
          erro: analiseDest.erro ?? 'Caminho de destino inválido.',
        };
      }

      if (regraNormalizada.tipoConversao !== 'CONSTANTE') {
        const analiseOrig = analisarCaminhoOrigem(regraNormalizada.caminhoOrigem);
        if (!analiseOrig.ok) {
          return {
            ok: false,
            erro: analiseOrig.erro ?? 'Caminho de origem inválido.',
          };
        }
      } else if (!regraNormalizada.parametroConversao.trim()) {
        return {
          ok: false,
          erro: 'Informe o valor literal para a regra CONSTANTE.',
        };
      }

      if (regraNormalizada.tipoConversao === 'TRANSFORMACAO') {
        const erroTransformacao = validarParametroTransformacao(regraNormalizada.parametroConversao);
        if (erroTransformacao) {
          return {
            ok: false,
            erro: erroTransformacao,
          };
        }
      } else if (
        regraNormalizada.tipoConversao === 'EXPRESSAO' &&
        !sintaxeJsonataValida(regraNormalizada.parametroConversao)
      ) {
        return {
          ok: false,
          erro: 'Informe uma expressão JSONata válida para a regra EXPRESSAO.',
        };
      }

      if (
        regraNormalizada.condicaoObrigatoriedade &&
        !sintaxeJsonataValida(regraNormalizada.condicaoObrigatoriedade)
      ) {
        return {
          ok: false,
          erro: 'Informe uma condição JSONata válida para condicaoObrigatoriedade.',
        };
      }

      const tabelaNormalizada = params.tabela
        ? { ...params.tabela, nome: params.tabela.nome.trim() }
        : undefined;

      if (tabelaNormalizada) {
        if (!tabelaNormalizada.nome) {
          return {
            ok: false,
            erro: 'Informe o nome da tabela de domínio.',
          };
        }
        const dominioDuplicado = draftConfig.dominios.some(
          (d) =>
            d.nome === tabelaNormalizada.nome &&
            d.nome !== params.nomeDominioAnterior
        );
        if (dominioDuplicado) {
          return {
            ok: false,
            erro: `Já existe um domínio com o nome "${tabelaNormalizada.nome}".`,
          };
        }
      }

      // valida conflitos de destino no sentido atual antes de comitar no rascunho
      const mapAtual = draftConfig.mapeamentos.find((m) => m.recurso === recursoAtual);
      const listaAtual =
        sentidoAtual === 'LEGADO_PARA_FHIR'
          ? (mapAtual?.toFHIR ?? [])
          : (mapAtual?.toLegado ?? []);
      const chaveSubstituicao = params.caminhoDestinoOriginal ?? regraNormalizada.caminhoDestino;
      const idxExistente = listaAtual.findIndex((r) => r.caminhoDestino === chaveSubstituicao);
      const destinosSimulados = listaAtual.map((r) => r.caminhoDestino);
      if (idxExistente >= 0) {
        destinosSimulados[idxExistente] = regraNormalizada.caminhoDestino;
      } else {
        destinosSimulados.push(regraNormalizada.caminhoDestino);
      }

      const conflitos = validarDestinosDoSentido(destinosSimulados);
      if (conflitos.size > 0) {
        const primeiraMsg = conflitos.values().next().value as string;
        return {
          ok: false,
          erro: primeiraMsg,
        };
      }

      let tabelaInversaGerada: DominioValores | undefined;

      if (params.aplicarInversa) {
        if (regraNormalizada.tipoConversao === 'CONSTANTE') {
          return {
            ok: false,
            erro: 'Regras do tipo CONSTANTE não possuem caminho de origem para gerar regra inversa automática.',
          };
        }
        if (
          regraNormalizada.tipoConversao === 'TRANSFORMACAO' ||
          regraNormalizada.tipoConversao === 'EXPRESSAO'
        ) {
          return {
            ok: false,
            erro: `Regras do tipo ${regraNormalizada.tipoConversao} não permitem gerar regra inversa automática.`,
          };
        }
        if (regraNormalizada.condicaoObrigatoriedade) {
          return {
            ok: false,
            erro: 'Regras com condição de obrigatoriedade não permitem gerar regra inversa automática.',
          };
        }
        const destinoInverso = converterOrigemParaDestinoInverso(regraNormalizada.caminhoOrigem);
        if (!destinoInverso) {
          return {
            ok: false,
            erro: 'Não é possível inverter uma regra cuja origem é a raiz "$".',
          };
        }

        const origemInversa = converterDestinoParaOrigemInversa(regraNormalizada.caminhoDestino);
        const regraOriginal = idxExistente >= 0 ? listaAtual[idxExistente] : undefined;
        const origemInversaAnterior = regraOriginal
          ? converterDestinoParaOrigemInversa(regraOriginal.caminhoDestino)
          : undefined;
        const destinoInversoAnterior =
          regraOriginal && regraOriginal.tipoConversao !== 'CONSTANTE'
            ? converterOrigemParaDestinoInverso(regraOriginal.caminhoOrigem)
            : undefined;

        const listaOposta =
          sentidoAtual === 'LEGADO_PARA_FHIR'
            ? (mapAtual?.toLegado ?? [])
            : (mapAtual?.toFHIR ?? []);
        const idxOpostoExistente = listaOposta.findIndex(
          (r) => r.caminhoDestino === destinoInverso
        );
        const regraOpostaExistente =
          idxOpostoExistente >= 0 ? listaOposta[idxOpostoExistente] : undefined;
        const ehAtualizacaoReciproca =
          regraOpostaExistente !== undefined &&
          regraOpostaExistente.tipoConversao !== 'CONSTANTE' &&
          (regraOpostaExistente.caminhoOrigem === origemInversa ||
            (origemInversaAnterior !== undefined &&
              destinoInversoAnterior === destinoInverso &&
              regraOpostaExistente.caminhoOrigem === origemInversaAnterior));

        const destinosOpostosSimulados = listaOposta.map((r) => r.caminhoDestino);
        if (ehAtualizacaoReciproca) {
          destinosOpostosSimulados[idxOpostoExistente] = destinoInverso;
        } else {
          destinosOpostosSimulados.push(destinoInverso);
        }
        const conflitosOpostos = validarDestinosDoSentido(destinosOpostosSimulados);
        if (conflitosOpostos.size > 0) {
          const primeiraMsg = conflitosOpostos.values().next().value as string;
          return {
            ok: false,
            erro: `Inversão automática bloqueada no sentido oposto: ${primeiraMsg}`,
          };
        }

        if (tabelaNormalizada) {
          const { tabelaInversa, colisoes } = criarTabelaInversa(tabelaNormalizada);
          if (colisoes.length > 0) {
            return {
              ok: false,
              erro: `Inversão automática bloqueada: códigos de destino duplicados [${colisoes.join(', ')}] tornam o mapeamento inverso ambíguo.`,
            };
          }
          const inversaPertenceAReciproca =
            ehAtualizacaoReciproca &&
            regraOpostaExistente.tipoConversao === 'DOMINIO' &&
            regraOpostaExistente.parametroConversao === tabelaInversa.nome;
          const inversaJaExiste =
            !inversaPertenceAReciproca &&
            draftConfig.dominios.some(
              (d) =>
                d.nome === tabelaInversa.nome &&
                d.nome !== params.nomeDominioAnterior
            );
          if (inversaJaExiste) {
            return {
              ok: false,
              erro: `Inversão automática bloqueada: já existe um domínio com o nome "${tabelaInversa.nome}".`,
            };
          }
          tabelaInversaGerada = tabelaInversa;
        }
      }

      setDraftConfig((prev) => {
        let next = structuredClone(prev);

        if (
          tabelaNormalizada &&
          params.nomeDominioAnterior &&
          params.nomeDominioAnterior !== tabelaNormalizada.nome
        ) {
          next = renomearDominioNaConfig(
            next,
            params.nomeDominioAnterior,
            tabelaNormalizada.nome
          ).configAtualizada;
        }

        const upsertDominio = (tab: DominioValores) => {
          const idx = next.dominios.findIndex((d) => d.nome === tab.nome);
          if (idx >= 0) next.dominios[idx] = tab;
          else next.dominios.push(tab);
        };

        const upsertRegra = (
          sentido: SentidoTipo,
          regraAlvo: RegraCampo,
          destinoSubstituir?: string
        ) => {
          let map = next.mapeamentos.find((m) => m.recurso === recursoAtual);
          if (!map) {
            map = { recurso: recursoAtual, toLegado: [], toFHIR: [] };
            next.mapeamentos.push(map);
          }
          const lista = sentido === 'LEGADO_PARA_FHIR' ? map.toFHIR : map.toLegado;
          const alvoBusca = destinoSubstituir ?? regraAlvo.caminhoDestino;
          const idx = lista.findIndex((r) => r.caminhoDestino === alvoBusca);
          if (idx >= 0) lista[idx] = regraAlvo;
          else lista.push(regraAlvo);
          const ordem = sentido === sentidoAtual
            ? camposLegadoAtuais.map((campo) => campo.caminho)
            : ordemLegadoPorContexto[`${recursoAtual}:${sentido}`];
          if (ordem) {
            const chaveLista = sentido === 'LEGADO_PARA_FHIR' ? 'toFHIR' : 'toLegado';
            map[chaveLista] = ordenarRegrasPelosCampos(lista, sentido, ordem);
          }
        };

        if (tabelaNormalizada) upsertDominio(tabelaNormalizada);
        upsertRegra(sentidoAtual, regraNormalizada, params.caminhoDestinoOriginal);

        if (params.aplicarInversa && regraNormalizada.tipoConversao !== 'CONSTANTE') {
          const sentidoOposto: SentidoTipo =
            sentidoAtual === 'LEGADO_PARA_FHIR'
              ? 'FHIR_PARA_LEGADO'
              : 'LEGADO_PARA_FHIR';

          const origemInversa = converterDestinoParaOrigemInversa(
            regraNormalizada.caminhoDestino
          );
          const destinoInverso = converterOrigemParaDestinoInverso(
            regraNormalizada.caminhoOrigem
          );

          if (regraNormalizada.tipoConversao === 'DIRETA') {
            upsertRegra(sentidoOposto, {
              tipoConversao: 'DIRETA',
              caminhoOrigem: origemInversa,
              caminhoDestino: destinoInverso,
              parametroConversao: null,
              obrigatorio: regraNormalizada.obrigatorio,
            });
          } else if (tabelaInversaGerada) {
            upsertDominio(tabelaInversaGerada);
            upsertRegra(sentidoOposto, {
              tipoConversao: 'DOMINIO',
              caminhoOrigem: origemInversa,
              caminhoDestino: destinoInverso,
              parametroConversao: tabelaInversaGerada.nome,
              obrigatorio: regraNormalizada.obrigatorio,
            });
          }
        }

        return next;
      });

      return { ok: true };
    },
    [camposLegadoAtuais, draftConfig.dominios, draftConfig.mapeamentos, ordemLegadoPorContexto, recursoAtual, sentidoAtual]
  );

  const removerConexao = useCallback(
    (caminhoDestino: string) => {
      setDraftConfig((prev) => {
        const next = structuredClone(prev);
        const map = next.mapeamentos.find((m) => m.recurso === recursoAtual);
        if (!map) return next;
        if (sentidoAtual === 'LEGADO_PARA_FHIR') {
          map.toFHIR = map.toFHIR.filter((r) => r.caminhoDestino !== caminhoDestino);
        } else {
          map.toLegado = map.toLegado.filter((r) => r.caminhoDestino !== caminhoDestino);
        }
        return next;
      });
    },
    [recursoAtual, sentidoAtual]
  );

  const salvarDominio = (tabela: DominioValores, nomeAnterior?: string): ResultadoAcaoLocal => {
    if (tabela.nome !== nomeAnterior && draftConfig.dominios.some((d) => d.nome === tabela.nome)) {
      return { ok: false, erro: `Já existe um domínio com o nome "${tabela.nome}".` };
    }

    setDraftConfig((prev) => {
      if (!nomeAnterior) return { ...prev, dominios: [...prev.dominios, tabela] };
      const next = nomeAnterior === tabela.nome
        ? prev
        : renomearDominioNaConfig(prev, nomeAnterior, tabela.nome).configAtualizada;
      return { ...next, dominios: next.dominios.map((d) => d.nome === tabela.nome ? tabela : d) };
    });
    return { ok: true };
  };

  const excluirDominio = useCallback(
    (nomeDominio: string): ResultadoAcaoLocal => {
      const refs = listarReferenciasDominio(draftConfig, nomeDominio);
      if (refs.length > 0) {
        const detalhes = refs
          .map((r) => `${r.recurso}.${r.lista}[${r.indiceRegra}] (${r.caminhoDestino})`)
          .join(', ');
        return {
          ok: false,
          erro: `Não é possível excluir o domínio "${nomeDominio}" pois ele é referenciado em ${refs.length} regra(s): ${detalhes}.`,
        };
      }
      setDraftConfig((prev) => ({
        ...prev,
        dominios: prev.dominios.filter((d) => d.nome !== nomeDominio),
      }));
      return { ok: true };
    },
    [draftConfig]
  );

  const descartarRascunho = useCallback(() => {
    setDraftConfig(structuredClone(baselineConfig));
    setOrdemLegadoPorContexto({});
    setResultadoOperacao(null);
  }, [baselineConfig]);

  const importarEAtivarConfiguracao = useCallback(
    async (configImportada: MapeamentoConfig) => {
      if (editorDesatualizado) {
        setResultadoOperacao({
          acao: 'IMPORTAR',
          sucesso: false,
          timestamp: new Date().toISOString(),
          mensagemResumo:
            'Importação e ativação bloqueadas porque o editor está desatualizado em relação ao servidor.',
          erros: [
            {
              local: 'Editor desatualizado',
              motivo:
                'Recarregue a configuração ativa do servidor antes de importar e ativar uma nova configuração.',
              severidade: 'ERRO',
            },
          ],
          avisos: [],
        });
        return;
      }

      const validacao = validarConfiguracaoDesconhecida(configImportada, catalogoFhir);
      if (!validacao.ok || !validacao.config) {
        setResultadoOperacao({
          acao: 'IMPORTAR',
          sucesso: false,
          timestamp: new Date().toISOString(),
          mensagemResumo:
            'Importação rejeitada (RF012). A configuração ativa não foi alterada.',
          erros: validacao.erros,
          avisos: validacao.avisos,
        });
        return;
      }

      setCarregando(true);
      try {
        const res = await gateway.salvarConfiguracao(validacao.config);
        if (res.sucesso) {
          const confirmada = serializarConfigParaContrato(
            res.configConfirmada ?? validacao.config
          );
          setActiveConfig(structuredClone(confirmada));
          setDraftConfig(structuredClone(confirmada));
          setOrdemLegadoPorContexto({});
          setEstadoConexao('SINCRONIZADO');
        }
        setResultadoOperacao({
          ...res,
          acao: 'IMPORTAR',
        });
      } catch {
        setResultadoOperacao({
          acao: 'IMPORTAR',
          sucesso: false,
          timestamp: new Date().toISOString(),
          mensagemResumo:
            'Falha ao importar configuração. A configuração anterior permanece ativa.',
          erros: [
            {
              local: 'API (Importar e Ativar)',
              motivo: 'Servidor indisponível ou erro de rede.',
              severidade: 'ERRO',
            },
          ],
          avisos: [],
        });
      } finally {
        setCarregando(false);
      }
    },
    [catalogoFhir, editorDesatualizado, gateway]
  );

  const carregarImportadaNoRascunho = useCallback(
    (config: MapeamentoConfig, avisos: ErroValidacao[]) => {
      setDraftConfig(structuredClone(serializarConfigParaContrato(config)));
      setOrdemLegadoPorContexto({});
      setResultadoOperacao({
        acao: 'IMPORTAR',
        sucesso: true,
        timestamp: new Date().toISOString(),
        mensagemResumo:
          'Configuração carregada no rascunho para revisão. Salve quando estiver pronto.',
        erros: [],
        avisos,
      });
    },
    []
  );

  const carregarExemploObservation = () => {
    const exemplo = structuredClone(MAPEAMENTO_OBSERVATION_GUIA);
    const dominios = [...draftConfig.dominios];
    const nomes = new Map<string, string>();

    for (const tabela of exemplo.dominios) {
      const original = tabela.nome;
      let nome = original;
      let sufixo = 1;
      let existente = dominios.find((dominio) => dominio.nome === nome);
      const pares = Object.entries(tabela.equivalencia);
      while (existente) {
        const equivalencia = existente.equivalencia;
        if (pares.length === Object.keys(equivalencia).length
          && pares.every(([chave, valor]) => equivalencia[chave] === valor)) break;
        nome = `${original}_guia${sufixo === 1 ? '' : sufixo}`;
        sufixo++;
        existente = dominios.find((dominio) => dominio.nome === nome);
      }
      if (!existente) dominios.push({ ...tabela, nome });
      nomes.set(original, nome);
    }

    const observation = exemplo.mapeamentos[0]!;
    for (const regra of [...observation.toFHIR, ...observation.toLegado]) {
      if (regra.tipoConversao === 'DOMINIO') {
        regra.parametroConversao = nomes.get(regra.parametroConversao)!;
      }
    }
    const mapeamentos = [...draftConfig.mapeamentos];
    const indice = mapeamentos.findIndex(({ recurso }) => recurso === 'Observation');
    if (indice < 0) mapeamentos.push(observation);
    else mapeamentos[indice] = observation;

    setDraftConfig({ mapeamentos, dominios });
    setOrdemLegadoPorContexto((prev) => ({
      ...prev, 'Observation:LEGADO_PARA_FHIR': undefined, 'Observation:FHIR_PARA_LEGADO': undefined,
    }));
    setCamposLegadoPorRecurso((prev) => {
      const campos = new Map((prev.Observation ?? []).map((campo) => [campo.caminho, campo]));
      for (const campo of extrairCamposSimples(OBSERVATION_LEGADO_GUIA)) {
        campos.set(campo.caminho, { ...campo, manual: campos.get(campo.caminho)?.manual });
      }
      return { ...prev, Observation: [...campos.values()] };
    });
    setExemplosTeste((prev) => ({
      ...prev,
      'Observation:LEGADO_PARA_FHIR': OBSERVATION_LEGADO_GUIA,
      'Observation:FHIR_PARA_LEGADO': OBSERVATION_FHIR_GUIA,
    }));
    navegarParaContexto('Observation', 'LEGADO_PARA_FHIR');
    setResultadoOperacao((anterior) => anterior?.contexto ? null : anterior);
  };

  const registrarErroImportacao = useCallback(
    (erros: ErroValidacao[], avisos: ErroValidacao[]) => {
      setResultadoOperacao({
        acao: 'IMPORTAR',
        sucesso: false,
        timestamp: new Date().toISOString(),
        mensagemResumo:
          'Importação rejeitada. A configuração ativa não foi alterada.',
        erros,
        avisos,
      });
    },
    []
  );

  const validarMapeamento = useCallback(async () => {
    const canonica = serializarConfigParaContrato(draftConfig);
    const resumoLocal = avaliarPendenciasRecurso(
      canonica,
      recursoAtual,
      sentidoAtual,
      catalogoFhir[recursoAtual].requisitos
    );
    const pendencias = coletarPendenciasObrigatoriasFhir(canonica, catalogoFhir);
    setCarregando(true);
    try {
      const res = await gateway.validarConfiguracao(canonica);
      const chavesVistas = new Set(res.erros.map((e) => `${e.local}|${e.motivo}`));
      const errosLocaisExtras = [...resumoLocal.errosUx, ...pendencias].filter(
        (e) => !chavesVistas.has(`${e.local}|${e.motivo}`)
      );
      const errosCombinados = [...res.erros, ...errosLocaisExtras];
      const chavesPendencias = new Set(
        pendencias.map((p) => `${p.alvo?.recurso ?? ''}|${p.motivo}`)
      );
      const avisosFiltrados = res.avisos.filter(
        (a) => !chavesPendencias.has(`${a.alvo?.recurso ?? ''}|${a.motivo}`)
      );
      setResultadoOperacao({
        ...res,
        contexto: chaveContexto,
        sucesso: res.sucesso && errosCombinados.length === 0,
        mensagemResumo: res.sucesso && errosCombinados.length > 0
          ? 'A validação encontrou pendências no mapeamento.'
          : res.mensagemResumo,
        erros: errosCombinados,
        avisos: avisosFiltrados,
      });
    } catch {
      setResultadoOperacao({
        acao: 'VALIDAR',
        contexto: chaveContexto,
        sucesso: false,
        timestamp: new Date().toISOString(),
        mensagemResumo: 'Falha ao validar a configuração.',
        erros: [
          ...pendencias,
          {
            local: 'API (/api/config/validar)',
            motivo: 'Servidor indisponível ou erro de rede.',
            severidade: 'ERRO',
          },
        ],
        avisos: [],
      });
    } finally {
      setCarregando(false);
    }
  }, [catalogoFhir, chaveContexto, draftConfig, gateway, recursoAtual, sentidoAtual]);

  const testarMapeamento = useCallback(async () => {
    if (!exemploTesteAtual) {
      setResultadoOperacao({
        acao: 'TESTAR',
        contexto: chaveContexto,
        sucesso: false,
        timestamp: new Date().toISOString(),
        mensagemResumo: `Nenhum JSON de exemplo carregado para ${recursoAtual} (${sentidoAtual}).`,
        erros: [
          {
            local: `${recursoAtual} > ${sentidoAtual}`,
            motivo:
              'Carregue um JSON de exemplo antes de executar o teste de conversão.',
            severidade: 'ERRO',
          },
        ],
        avisos: [],
      });
      return;
    }

    setCarregando(true);
    try {
      const canonica = serializarConfigParaContrato(draftConfig);
      const res = await gateway.testarConversao({
        config: canonica,
        recurso: recursoAtual,
        sentido: sentidoAtual,
        exemploJson: exemploTesteAtual,
      });
      setResultadoOperacao({ ...res, contexto: chaveContexto });
    } catch {
      setResultadoOperacao({
        acao: 'TESTAR',
        sucesso: false,
        timestamp: new Date().toISOString(),
        mensagemResumo: 'Falha ao executar teste de conversão.',
        erros: [
          {
            local: 'API (/testar)',
            motivo: 'Servidor indisponível ou erro de rede.',
            severidade: 'ERRO',
          },
        ],
        avisos: [],
      });
    } finally {
      setCarregando(false);
    }
  }, [chaveContexto, draftConfig, exemploTesteAtual, gateway, recursoAtual, sentidoAtual]);

  const salvarMapeamento = useCallback(async () => {
    if (editorDesatualizado) {
      setResultadoOperacao({
        acao: 'SALVAR',
        sucesso: false,
        timestamp: new Date().toISOString(),
        mensagemResumo:
          'Salvamento bloqueado porque o editor está desatualizado em relação ao servidor.',
        erros: [
          {
            local: 'Editor desatualizado',
            motivo:
              'Recarregue a configuração ativa do servidor antes de salvar para não sobrescrever a versão reativada.',
            severidade: 'ERRO',
          },
        ],
        avisos: [],
      });
      return;
    }

    setCarregando(true);
    try {
      const canonica = serializarConfigParaContrato(draftConfig);
      const pendencias = coletarPendenciasObrigatoriasFhir(canonica, catalogoFhir);
      if (pendencias.length > 0) {
        setResultadoOperacao({
          acao: 'SALVAR',
          sucesso: false,
          timestamp: new Date().toISOString(),
          mensagemResumo: 'Mapeie os campos obrigatórios antes de salvar.',
          erros: pendencias,
          avisos: [],
        });
        return;
      }
      const snapshotSubmetido = JSON.stringify(canonica);
      const res = await gateway.salvarConfiguracao(canonica);
      if (res.sucesso) {
        const confirmada = serializarConfigParaContrato(
          res.configConfirmada ?? canonica
        );
        setActiveConfig(structuredClone(confirmada));
        // Preserva edições feitas no rascunho enquanto o POST estava em andamento.
        setDraftConfig((prevDraft) =>
          JSON.stringify(serializarConfigParaContrato(prevDraft)) === snapshotSubmetido
            ? structuredClone(confirmada)
            : prevDraft
        );
        setEstadoConexao('SINCRONIZADO');
      }
      setResultadoOperacao(res);
    } catch {
      setResultadoOperacao({
        acao: 'SALVAR',
        sucesso: false,
        timestamp: new Date().toISOString(),
        mensagemResumo:
          'Falha ao salvar. O rascunho foi preservado e a configuração anterior permanece ativa.',
        erros: [
          {
            local: 'API (POST /api/config)',
            motivo: 'Servidor indisponível ou erro de rede.',
            severidade: 'ERRO',
          },
        ],
        avisos: [],
      });
    } finally {
      setCarregando(false);
    }
  }, [catalogoFhir, draftConfig, editorDesatualizado, gateway]);

  const podeReativarVersao = !gateway.modoMock && estadoConexao !== 'ERRO_CONSULTA';

  const reativarVersao = useCallback(
    async (versao: number) => {
      if (gateway.modoMock) {
        setResultadoOperacao({
          acao: 'REATIVAR',
          sucesso: false,
          timestamp: new Date().toISOString(),
          mensagemResumo:
            'Reativação de versão histórica indisponível no modo mock local.',
          erros: [
            {
              local: 'Modo Mock Local',
              motivo:
                'Conecte ao servidor Spring Boot para reativar versões históricas.',
              severidade: 'ERRO',
            },
          ],
          avisos: [],
        });
        return;
      }

      if (estadoConexao === 'ERRO_CONSULTA') {
        setResultadoOperacao({
          acao: 'REATIVAR',
          sucesso: false,
          timestamp: new Date().toISOString(),
          mensagemResumo:
            'Reativação bloqueada porque a interface está offline.',
          erros: [
            {
              local: 'API /api/config/versoes',
              motivo:
                'Restabeleça a conexão com o servidor antes de reativar uma versão histórica.',
              severidade: 'ERRO',
            },
          ],
          avisos: [],
        });
        return;
      }

      if (!Number.isInteger(versao) || versao < 1 || versao > 2147483647) {
        setResultadoOperacao({
          acao: 'REATIVAR',
          sucesso: false,
          timestamp: new Date().toISOString(),
          mensagemResumo: 'Número de versão inválido para reativação.',
          erros: [
            {
              local: 'Versão solicitada',
              motivo: 'Informe um número de versão inteiro positivo válido.',
              severidade: 'ERRO',
            },
          ],
          avisos: [],
        });
        return;
      }

      setCarregando(true);
      try {
        const res = await gateway.reativarVersao(versao);
        if (!res.sucesso) {
          setResultadoOperacao(res);
          return;
        }

        const numeroVersao = res.versaoReativada?.versao ?? versao;
        try {
          const ativaAtualizada = serializarConfigParaContrato(
            await gateway.buscarConfiguracaoAtiva()
          );
          setActiveConfig(structuredClone(ativaAtualizada));
          setDraftConfig(structuredClone(ativaAtualizada));
          setOrdemLegadoPorContexto({});
          setEstadoConexao('SINCRONIZADO');
          setEditorDesatualizado(false);
          setResultadoOperacao({
            ...res,
            mensagemResumo: `Versão ${numeroVersao} reativada e configuração ativa recarregada.`,
          });
        } catch (errReload: unknown) {
          if (errReload instanceof NaoAutenticadoError) {
            return;
          }
          setEditorDesatualizado(true);
          setResultadoOperacao({
            acao: 'REATIVAR',
            sucesso: false,
            timestamp: new Date().toISOString(),
            mensagemResumo: `Versão ${numeroVersao} reativada no servidor, mas falhou o recarregamento da configuração ativa.`,
            erros: [
              {
                local: 'Recarga da configuração ativa (/api/config/ativa)',
                motivo:
                  errReload instanceof Error && errReload.message
                    ? errReload.message
                    : 'Não foi possível recarregar a configuração ativa após a reativação.',
                severidade: 'ERRO',
              },
            ],
            avisos: [
              {
                local: 'Editor desatualizado',
                motivo:
                  'O editor ainda exibe a configuração anterior; recarregue antes de editar ou salvar para não sobrescrever a versão reativada.',
                severidade: 'AVISO',
              },
            ],
          });
        }
      } catch (err: unknown) {
        if (err instanceof NaoAutenticadoError) {
          return;
        }
        setResultadoOperacao({
          acao: 'REATIVAR',
          sucesso: false,
          timestamp: new Date().toISOString(),
          mensagemResumo:
            'Falha ao reativar versão. A configuração ativa anterior permanece em uso.',
          erros: [
            {
              local: `API (POST /api/config/versoes/${versao}/reativar)`,
              motivo: 'Servidor indisponível ou erro de rede.',
              severidade: 'ERRO',
            },
          ],
          avisos: [],
        });
      } finally {
        setCarregando(false);
      }
    },
    [estadoConexao, gateway]
  );

  const recarregarConfiguracaoAtiva = useCallback(async () => {
    setCarregando(true);
    try {
      const ativaAtualizada = serializarConfigParaContrato(
        await gateway.buscarConfiguracaoAtiva()
      );
      setActiveConfig(structuredClone(ativaAtualizada));
      setDraftConfig(structuredClone(ativaAtualizada));
      setOrdemLegadoPorContexto({});
      setEstadoConexao('SINCRONIZADO');
      setEditorDesatualizado(false);
      setResultadoOperacao({
        acao: 'REATIVAR',
        sucesso: true,
        timestamp: new Date().toISOString(),
        mensagemResumo: 'Configuração ativa recarregada do servidor.',
        erros: [],
        avisos: [],
      });
    } catch (err: unknown) {
      if (err instanceof NaoAutenticadoError) {
        return;
      }
      const motivo =
        err instanceof SemConfigAtivaError
          ? 'Nenhuma configuração ativa foi encontrada no servidor.'
          : err instanceof AcessoNegadoError
          ? err.message
          : err instanceof Error && err.message
          ? err.message
          : 'Não foi possível recarregar a configuração ativa do servidor.';
      setResultadoOperacao({
        acao: 'REATIVAR',
        sucesso: false,
        timestamp: new Date().toISOString(),
        mensagemResumo: 'Falha ao recarregar a configuração ativa do servidor.',
        erros: [
          {
            local: 'Recarga da configuração ativa (/api/config/ativa)',
            motivo,
            severidade: 'ERRO',
          },
        ],
        avisos: [],
      });
    } finally {
      setCarregando(false);
    }
  }, [gateway]);

  return {
    activeConfig,
    draftConfig,
    estadoConexao,
    editorDesatualizado,
    recursoAtual,
    sentidoAtual,
    selecionarSentido,
    recursoPendenteTroca,
    camposLegadoAtuais,
    exemploTesteAtual,
    resultadoOperacao: !resultadoOperacao?.contexto || resultadoOperacao.contexto === chaveContexto
      ? resultadoOperacao
      : null,
    fecharResultado: () => setResultadoOperacao(null),
    carregando,
    isDirty,
    registrarMoldeLegado,
    registrarExemploFhirTeste,
    adicionarCampoLegado,
    moverCampoLegado,
    selecionarRecursoPreservandoRascunho,
    solicitarTrocaRecurso,
    confirmarTrocaDescartandoRascunho,
    cancelarTrocaRecurso,
    navegarParaContexto,
    salvarRegraNoRascunho,
    removerConexao,
    salvarDominio,
    excluirDominio,
    descartarRascunho,
    importarEAtivarConfiguracao,
    carregarImportadaNoRascunho,
    carregarExemploObservation,
    registrarErroImportacao,
    validarMapeamento,
    testarMapeamento,
    salvarMapeamento,
    podeReativarVersao,
    reativarVersao,
    recarregarConfiguracaoAtiva,
  };
}
