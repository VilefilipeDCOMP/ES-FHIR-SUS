package br.ufs.fhirsus.config.domain;

import br.ufs.fhirsus.map.MapeamentoConfig;
import br.ufs.fhirsus.map.SentidoConversao;
import java.util.ArrayList;
import java.util.List;
import tools.jackson.core.JacksonException;
import tools.jackson.core.StreamReadFeature;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

public class ConfigParser {

    private static final int LIMITE_CARACTERES = 1_000_000;
    private static final int LIMITE_EXEMPLO_CARACTERES = 1_000_000;
    private static final int LIMITE_TESTE_CARACTERES = 2_100_000;

    private final JsonMapper mapper = JsonMapper.builder()
            .enable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES)
            .enable(DeserializationFeature.USE_BIG_DECIMAL_FOR_FLOATS)
            .enable(StreamReadFeature.STRICT_DUPLICATE_DETECTION)
            .build();

    public MapeamentoConfig parse(String conteudo) {
        validarConteudo(conteudo, LIMITE_CARACTERES);
        try {
            return mapper.readValue(conteudo, MapeamentoConfig.class);
        } catch (JacksonException e) {
            throw new ConfigSintaxeException("Erro de JSON: " + primeiraLinha(e.getMessage()), e);
        }
    }

    public RequisicaoTesteConversao parseTeste(String conteudo) {
        validarConteudo(conteudo, LIMITE_TESTE_CARACTERES);
        EnvelopeTeste envelope;
        try {
            envelope = mapper.readValue(conteudo, EnvelopeTeste.class);
        } catch (JacksonException e) {
            throw new ConfigSintaxeException("Erro de JSON: " + primeiraLinha(e.getMessage()), e);
        }
        if (envelope == null) {
            throw new ConfigSintaxeException("Objeto de requisição ausente");
        }

        List<ErroValidacao> erros = new ArrayList<>();
        if (envelope.config() == null || !envelope.config().isObject()) {
            erros.add(new ErroValidacao("config", "obrigatório (objeto de configuração)"));
        }
        if (envelope.recurso() == null || envelope.recurso().isBlank()) {
            erros.add(new ErroValidacao("recurso", "obrigatório"));
        }
        SentidoConversao sentido = converterSentido(envelope.sentido(), erros);
        if (envelope.exemploJson() == null || !envelope.exemploJson().isObject()) {
            erros.add(new ErroValidacao("exemploJson", "obrigatório (objeto JSON)"));
        }
        if (!erros.isEmpty()) {
            throw new RequisicaoTesteInvalidaException(erros);
        }

        String configTexto = envelope.config().toString();
        if (configTexto.length() > LIMITE_CARACTERES) {
            throw new ConfigSintaxeException("Conteúdo acima do limite de " + LIMITE_CARACTERES + " caracteres");
        }

        String exemploTexto = envelope.exemploJson().toString();
        if (exemploTexto.length() > LIMITE_EXEMPLO_CARACTERES) {
            throw new ConfigSintaxeException(
                    "exemploJson acima do limite de " + LIMITE_EXEMPLO_CARACTERES + " caracteres");
        }

        MapeamentoConfig config;
        try {
            config = mapper.treeToValue(envelope.config(), MapeamentoConfig.class);
        } catch (JacksonException e) {
            throw new ConfigSintaxeException("Erro de JSON: " + primeiraLinha(e.getMessage()), e);
        }

        return new RequisicaoTesteConversao(
                config,
                envelope.recurso().trim(),
                sentido,
                (ObjectNode) envelope.exemploJson());
    }

    private static void validarConteudo(String conteudo, int limite) {
        if (conteudo == null || conteudo.isBlank()) {
            throw new ConfigSintaxeException("Conteúdo vazio");
        }
        if (conteudo.length() > limite) {
            throw new ConfigSintaxeException("Conteúdo acima do limite de " + limite + " caracteres");
        }
    }

    private static SentidoConversao converterSentido(String sentido, List<ErroValidacao> erros) {
        if (sentido == null || sentido.isBlank()) {
            erros.add(new ErroValidacao("sentido", "obrigatório (FHIR_PARA_LEGADO ou LEGADO_PARA_FHIR)"));
            return null;
        }
        return switch (sentido.trim()) {
            case "FHIR_PARA_LEGADO" -> SentidoConversao.TO_LEGADO;
            case "LEGADO_PARA_FHIR" -> SentidoConversao.TO_FHIR;
            default -> {
                erros.add(new ErroValidacao("sentido", "deve ser FHIR_PARA_LEGADO ou LEGADO_PARA_FHIR"));
                yield null;
            }
        };
    }

    private static String primeiraLinha(String s) {
        if (s == null) {
            return "formato inválido";
        }
        int i = s.indexOf('\n');
        return i < 0 ? s : s.substring(0, i);
    }

    private record EnvelopeTeste(JsonNode config, String recurso, String sentido, JsonNode exemploJson) {
    }
}
