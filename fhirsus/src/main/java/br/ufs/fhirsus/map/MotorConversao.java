package br.ufs.fhirsus.map;

import java.util.Collections;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentMap;
import java.util.function.UnaryOperator;

import com.dashjoin.jsonata.Jsonata;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.ObjectNode;
import tools.jackson.databind.node.StringNode;

import static br.ufs.fhirsus.map.FalhaConversao.Codigo.CAMPO_OBRIGATORIO;
import static br.ufs.fhirsus.map.FalhaConversao.Codigo.CODIGO_SEM_EQUIVALENCIA;
import static br.ufs.fhirsus.map.FalhaConversao.Codigo.CONFIGURACAO_INVALIDA;
import static br.ufs.fhirsus.map.FalhaConversao.Codigo.DOMINIO_INEXISTENTE;
import static br.ufs.fhirsus.map.FalhaConversao.Codigo.ENTRADA_INVALIDA;
import static br.ufs.fhirsus.map.FalhaConversao.Codigo.MAPEAMENTO_INEXISTENTE;
import static br.ufs.fhirsus.map.FalhaConversao.Codigo.VALOR_INVALIDO;

/** Transforma uma árvore JSON com as regras recebidas para um recurso e sentido. */
public final class MotorConversao {

    private static final int LIMITE_PLANOS_EM_CACHE = 32;

    private volatile PlanoConfiguracao ultimoPlano;
    private final Map<ChaveIdentidade, PlanoConfiguracao> planosEmCache = Collections.synchronizedMap(
            new LinkedHashMap<>(LIMITE_PLANOS_EM_CACHE, 0.75f, true) {
                @Override
                protected boolean removeEldestEntry(Map.Entry<ChaveIdentidade, PlanoConfiguracao> eldest) {
                    return size() > LIMITE_PLANOS_EM_CACHE;
                }
            });

    /**
     * Devolve um novo objeto JSON ou lança uma falha estruturada de conversão.
     * O payload e a configuração fornecidos continuam disponíveis ao chamador.
     */
    public ObjectNode converter(
            JsonNode payload, String recurso, SentidoConversao sentido, MapeamentoConfig configuracao) {
        if (payload == null || payload.isMissingNode() || recurso == null || recurso.isBlank() || sentido == null) {
            throw new FalhaConversao(ENTRADA_INVALIDA, null, "Informe payload, recurso e sentido.");
        }
        if (configuracao == null) {
            throw new FalhaConversao(CONFIGURACAO_INVALIDA, null, "Configuração não informada.");
        }

        PlanoConfiguracao plano = obterPlano(configuracao);
        List<RegraCompilada> regras = plano.regrasPara(recurso, sentido);
        Map<String, DominioValores> dominios = plano.dominios();
        SaidaJson saida = new SaidaJson();
        for (RegraCompilada compilada : regras) {
            RegraCampo regra = compilada.regra;
            CaminhoJson destino = compilada.destino();
            if (regra.getObrigatorio() == null || regra.getTipoConversao() == null) {
                throw new FalhaConversao(CONFIGURACAO_INVALIDA, destino.texto(),
                        "A regra deve informar obrigatorio e tipoConversao.");
            }
            boolean obrigatorio = exigirValor(payload, compilada);
            JsonNode valor = converterValor(payload, compilada, dominios);
            if (semValor(valor)) {
                if (obrigatorio) {
                    throw new FalhaConversao(CAMPO_OBRIGATORIO, destino.texto(),
                            "O campo obrigatório ficou sem valor.");
                }
                valor = null;
            }
            saida.registrar(destino, valor);
        }
        return saida.construir();
    }

    private PlanoConfiguracao obterPlano(MapeamentoConfig configuracao) {
        PlanoConfiguracao atual = ultimoPlano;
        if (atual != null && atual.configuracao == configuracao) {
            return atual;
        }
        ChaveIdentidade chave = new ChaveIdentidade(configuracao);
        PlanoConfiguracao plano = planosEmCache.get(chave);
        if (plano == null) {
            PlanoConfiguracao novo = new PlanoConfiguracao(configuracao);
            synchronized (planosEmCache) {
                plano = planosEmCache.get(chave);
                if (plano == null) {
                    plano = novo;
                    planosEmCache.put(chave, plano);
                }
            }
        }
        ultimoPlano = plano;
        return plano;
    }

    private static List<RegraCampo> selecionarRegras(
            String recurso, SentidoConversao sentido, MapeamentoConfig configuracao) {
        List<Mapeamento> mapeamentos = configuracao.mapeamentos().stream()
                .filter(mapeamento -> recurso.equals(mapeamento.recurso()))
                .toList();
        if (mapeamentos.size() > 1) {
            throw new FalhaConversao(CONFIGURACAO_INVALIDA, recurso, "Há mapeamentos duplicados para o recurso.");
        }
        if (mapeamentos.isEmpty()) {
            throw new FalhaConversao(MAPEAMENTO_INEXISTENTE, recurso, "Não há mapeamento para o recurso.");
        }
        Mapeamento mapeamento = mapeamentos.get(0);
        List<RegraCampo> regras = switch (sentido) {
            case TO_LEGADO -> mapeamento.toLegado();
            case TO_FHIR -> mapeamento.toFHIR();
        };
        if (regras.isEmpty()) {
            throw new FalhaConversao(MAPEAMENTO_INEXISTENTE, recurso,
                    "Não há regras para o sentido solicitado.");
        }
        return regras;
    }

    private static Map<String, DominioValores> indexarDominios(List<DominioValores> dominios) {
        Map<String, DominioValores> porNome = new HashMap<>();
        for (DominioValores dominio : dominios) {
            String nome = dominio.nome();
            if (nome == null || nome.isBlank() || porNome.putIfAbsent(nome, dominio) != null) {
                throw new FalhaConversao(CONFIGURACAO_INVALIDA, "dominios",
                        "Cada domínio deve ter um nome preenchido e único.");
            }
        }
        return Collections.unmodifiableMap(porNome);
    }

    private JsonNode converterValor(
            JsonNode payload, RegraCompilada compilada, Map<String, DominioValores> dominios) {
        RegraCampo regra = compilada.regra;
        String parametro = regra.getParametroConversao();
        return switch (regra.getTipoConversao()) {
            case DIRETA -> {
                if (parametro != null && !parametro.isBlank()) {
                    throw parametroInvalido(regra, "DIRETA exige parametroConversao vazio ou nulo.");
                }
                yield compilada.origem().ler(payload);
            }
            case DOMINIO -> converterDominio(payload, compilada, dominios);
            case CONSTANTE -> {
                if (parametro == null) {
                    throw parametroInvalido(regra, "CONSTANTE exige parametroConversao textual.");
                }
                yield StringNode.valueOf(parametro);
            }
            case TRANSFORMACAO -> converterTransformacao(payload, compilada);
            case EXPRESSAO -> converterExpressao(payload, compilada);
        };
    }

    private boolean exigirValor(JsonNode payload, RegraCompilada compilada) {
        RegraCampo regra = compilada.regra;
        if (!regra.getObrigatorio()) {
            return false;
        }
        if (regra.getCondicaoObrigatoriedade() == null) {
            return true;
        }
        var expressao = compilada.condicao();
        try {
            JsonNode resultado = AvaliadorJsonata.avaliar(expressao, payload, null);
            if (resultado == null || !resultado.isBoolean()) {
                throw new IllegalArgumentException("A condição de obrigatoriedade deve retornar um booleano.");
            }
            return resultado.asBoolean();
        } catch (IllegalArgumentException e) {
            throw new FalhaConversao(VALOR_INVALIDO, regra.getCaminhoDestino(),
                    "Falha na condição de obrigatoriedade. " + e.getMessage());
        }
    }

    private JsonNode converterTransformacao(JsonNode payload, RegraCompilada compilada) {
        UnaryOperator<JsonNode> transformacao = compilada.transformacao();
        CaminhoJson origem = compilada.origem();
        JsonNode valor = origem.ler(payload);
        if (semValor(valor)) {
            return valor;
        }
        try {
            return transformacao.apply(valor);
        } catch (IllegalArgumentException e) {
            throw new FalhaConversao(VALOR_INVALIDO, origem.texto(), e.getMessage());
        }
    }

    private JsonNode converterExpressao(JsonNode payload, RegraCompilada compilada) {
        var origem = compilada.origem();
        var valor = origem.ler(payload);
        var expressao = compilada.expressao();
        try {
            return AvaliadorJsonata.avaliar(expressao, payload, valor);
        } catch (IllegalArgumentException e) {
            throw new FalhaConversao(VALOR_INVALIDO, compilada.regra.getCaminhoDestino(), e.getMessage());
        }
    }

    private static Jsonata compilarJsonata(String fonte, String destino, String campo) {
        try {
            return AvaliadorJsonata.compilar(fonte);
        } catch (IllegalArgumentException e) {
            throw new FalhaConversao(CONFIGURACAO_INVALIDA, destino, "Campo " + campo + ". " + e.getMessage());
        }
    }

    private JsonNode converterDominio(
            JsonNode payload, RegraCompilada compilada, Map<String, DominioValores> dominios) {
        RegraCampo regra = compilada.regra;
        String nome = regra.getParametroConversao();
        if (nome == null || nome.isBlank()) {
            throw parametroInvalido(regra, "DOMINIO exige o nome da tabela em parametroConversao.");
        }
        DominioValores dominio = dominios.get(nome.strip());
        if (dominio == null) {
            throw new FalhaConversao(DOMINIO_INEXISTENTE, regra.getCaminhoDestino(),
                    "A tabela referenciada pela regra não foi configurada.");
        }
        CaminhoJson origem = compilada.origem();
        JsonNode valor = origem.ler(payload);
        if (semValor(valor)) {
            return valor;
        }
        if (!valor.isString()) {
            throw new FalhaConversao(VALOR_INVALIDO, origem.texto(), "DOMINIO exige um código textual.");
        }
        try {
            return dominio.buscarEquivalente(valor.asString())
                    .map(StringNode::valueOf)
                    .orElseThrow(() -> new FalhaConversao(CODIGO_SEM_EQUIVALENCIA, origem.texto(),
                            "O código de origem não possui equivalência na tabela."));
        } catch (IllegalStateException e) {
            throw new FalhaConversao(CONFIGURACAO_INVALIDA, origem.texto(), e.getMessage());
        }
    }

    private boolean semValor(JsonNode valor) {
        return valor == null || valor.isNull() || (valor.isString() && valor.asString().isBlank());
    }

    private static FalhaConversao parametroInvalido(RegraCampo regra, String mensagem) {
        return new FalhaConversao(CONFIGURACAO_INVALIDA, regra.getCaminhoDestino(), mensagem);
    }

    private static final class PlanoConfiguracao {

        private final MapeamentoConfig configuracao;
        private final ConcurrentMap<ChaveSentido, List<RegraCompilada>> regrasPorSentido = new ConcurrentHashMap<>();
        private volatile Map<String, DominioValores> dominiosIndexados;

        private PlanoConfiguracao(MapeamentoConfig configuracao) {
            this.configuracao = configuracao;
        }

        private List<RegraCompilada> regrasPara(String recurso, SentidoConversao sentido) {
            ChaveSentido chave = new ChaveSentido(recurso, sentido);
            List<RegraCompilada> emCache = regrasPorSentido.get(chave);
            if (emCache != null) {
                return emCache;
            }
            List<RegraCompilada> compiladas = selecionarRegras(recurso, sentido, configuracao).stream()
                    .map(RegraCompilada::new)
                    .toList();
            List<RegraCompilada> existente = regrasPorSentido.putIfAbsent(chave, compiladas);
            return existente != null ? existente : compiladas;
        }

        private Map<String, DominioValores> dominios() {
            Map<String, DominioValores> emCache = dominiosIndexados;
            if (emCache != null) {
                return emCache;
            }
            Map<String, DominioValores> indexados = indexarDominios(configuracao.dominios());
            dominiosIndexados = indexados;
            return indexados;
        }
    }

    private static final class RegraCompilada {

        private final RegraCampo regra;
        private volatile CaminhoJson destino;
        private volatile CaminhoJson origem;
        private volatile UnaryOperator<JsonNode> transformacao;
        private volatile Jsonata expressao;
        private volatile Jsonata condicao;

        private RegraCompilada(RegraCampo regra) {
            this.regra = regra;
        }

        private CaminhoJson destino() {
            CaminhoJson emCache = destino;
            if (emCache == null) {
                emCache = CaminhoJson.destino(regra.getCaminhoDestino());
                destino = emCache;
            }
            return emCache;
        }

        private CaminhoJson origem() {
            CaminhoJson emCache = origem;
            if (emCache == null) {
                emCache = CaminhoJson.origem(regra.getCaminhoOrigem());
                origem = emCache;
            }
            return emCache;
        }

        private UnaryOperator<JsonNode> transformacao() {
            UnaryOperator<JsonNode> emCache = transformacao;
            if (emCache == null) {
                try {
                    emCache = CatalogoTransformacoes.resolver(regra.getParametroConversao());
                } catch (IllegalArgumentException e) {
                    throw parametroInvalido(regra, e.getMessage());
                }
                transformacao = emCache;
            }
            return emCache;
        }

        private Jsonata expressao() {
            Jsonata emCache = expressao;
            if (emCache == null) {
                emCache = compilarJsonata(regra.getParametroConversao(), regra.getCaminhoDestino(), "parametroConversao");
                expressao = emCache;
            }
            return emCache;
        }

        private Jsonata condicao() {
            Jsonata emCache = condicao;
            if (emCache == null) {
                emCache = compilarJsonata(
                        regra.getCondicaoObrigatoriedade(), regra.getCaminhoDestino(), "condicaoObrigatoriedade");
                condicao = emCache;
            }
            return emCache;
        }
    }

    private record ChaveSentido(String recurso, SentidoConversao sentido) {}

    private static final class ChaveIdentidade {

        private final MapeamentoConfig configuracao;
        private final int hash;

        private ChaveIdentidade(MapeamentoConfig configuracao) {
            this.configuracao = configuracao;
            this.hash = System.identityHashCode(configuracao);
        }

        @Override
        public boolean equals(Object obj) {
            return this == obj || (obj instanceof ChaveIdentidade outra && this.configuracao == outra.configuracao);
        }

        @Override
        public int hashCode() {
            return hash;
        }
    }
}
