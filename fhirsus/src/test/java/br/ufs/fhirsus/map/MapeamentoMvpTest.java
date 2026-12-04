package br.ufs.fhirsus.map;

import br.ufs.fhirsus.config.domain.ConfigParser;
import br.ufs.fhirsus.config.domain.ConfigValidator;
import br.ufs.fhirsus.validacao.ValidadorFhir;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Named;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.junit.jupiter.api.extension.RegisterExtension;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.EnumSource;
import org.junit.jupiter.params.provider.MethodSource;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.EnumSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.function.Consumer;
import java.util.stream.Stream;
import java.util.stream.StreamSupport;

import static br.ufs.fhirsus.map.FalhaConversao.Codigo.CAMPO_OBRIGATORIO;
import static br.ufs.fhirsus.map.FalhaConversao.Codigo.CODIGO_SEM_EQUIVALENCIA;
import static br.ufs.fhirsus.map.FalhaConversao.Codigo.VALOR_INVALIDO;
import static br.ufs.fhirsus.map.SentidoConversao.TO_FHIR;
import static br.ufs.fhirsus.map.SentidoConversao.TO_LEGADO;
import static java.util.stream.Collectors.toSet;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class MapeamentoMvpTest {

    private static final JsonMapper JSON = JsonMapper.builder()
            .enable(DeserializationFeature.USE_BIG_DECIMAL_FOR_FLOATS)
            .build();

    @RegisterExtension
    final RelatorioConversao relatorio = new RelatorioConversao();

    private final MotorConversao motor = new MotorConversao();
    private final ValidadorFhir validador = new ValidadorFhir();
    private MapeamentoConfig configuracao;
    private MapeamentoConfig configDemo;
    private JsonNode exemplos;

    @BeforeAll
    void carregarDadosSinteticos() throws IOException {
        var parser = new ConfigParser();
        configuracao = parser.parse(lerArquivo("/fixtures/mapeamento-mvp-sintetico.json"));
        configDemo = parser.parse(lerArquivo("/mapeamento-demo-sintetico.json"));
        exemplos = JSON.readTree(lerArquivo("/fixtures/exemplos-mapeamento-mvp.json"));
    }

    @Test
    void configuracaoCobreOsRecursosDoMvpETodosOsTiposDeConversao() {
        // Arrange
        var recursosEsperados = ConfigValidator.RECURSOS;
        var tiposEsperados = EnumSet.allOf(TipoConversao.class);

        // Act
        var recursosConfigurados = configuracao.mapeamentos().stream().map(Mapeamento::recurso).collect(toSet());
        var regras = configuracao.mapeamentos().stream()
                .flatMap(mapeamento -> Stream.concat(mapeamento.toLegado().stream(), mapeamento.toFHIR().stream()))
                .toList();
        var tiposConfigurados = regras.stream().map(RegraCampo::getTipoConversao).collect(toSet());

        // Assert
        assertEquals(recursosEsperados, recursosConfigurados);
        assertEquals(recursosEsperados, exemplos.propertyNames());
        assertEquals(tiposEsperados, tiposConfigurados);
        assertTrue(regras.stream().anyMatch(regra -> Boolean.TRUE.equals(regra.getObrigatorio())
                && regra.getCondicaoObrigatoriedade() != null));
    }

    @ParameterizedTest(name = "{0} [{1}] — {2}")
    @MethodSource("casosDeConversao")
    void converteExemploSintetico(String recurso, SentidoConversao sentido, JsonNode exemplo) {
        // Arrange
        JsonNode fhir = exemplo.required("fhir");
        JsonNode legado = exemplo.required("legado");
        boolean paraFhir = sentido == TO_FHIR;
        JsonNode entrada = paraFhir ? legado : fhir;
        JsonNode esperado = paraFhir ? fhir : legado;

        // Act
        JsonNode gerado = motor.converter(entrada, recurso, sentido, configuracao);

        // Assert
        relatorio.conversao(entrada, esperado, gerado);
        assertEquals(esperado, gerado, () -> recurso + " [" + sentido + "]");
        if (paraFhir) {
            var resultadoValidacao = validador.validar(gerado.toString(), recurso);
            assertTrue(resultadoValidacao.isSuccessful(), () -> resultadoValidacao.getMessages().toString());
        }
    }

    @ParameterizedTest(name = "Equivalências bidirecionais de {0}")
    @MethodSource("dominiosConfigurados")
    void todosOsCodigosDaTabelaTemEquivalenciaUnicaNosDoisSentidos(DominioValores dominio) {
        // Arrange
        var equivalencias = dominio.equivalencia();

        equivalencias.forEach((legado, fhir) -> {
            // Act
            var convertidoParaFhir = dominio.buscarEquivalente(legado);
            var convertidoParaLegado = dominio.buscarEquivalente(fhir);

            // Assert
            assertEquals(Optional.of(fhir), convertidoParaFhir, dominio.nome() + " / " + legado);
            assertEquals(Optional.of(legado), convertidoParaLegado, dominio.nome() + " / " + fhir);
        });
    }

    @Test
    void rejeitaPedidoSemIdentificadorDoSistemaDaClinica() {
        // Arrange
        var entrada = exemplos.required("ServiceRequest").required("fhir").asObject().deepCopy();
        entrada.putArray("identifier").addObject()
                .put("system", "https://clinica.example/identificadores/externos")
                .put("value", "EXT-999");

        // Act
        var falha = assertThrows(FalhaConversao.class,
                () -> motor.converter(entrada, "ServiceRequest", TO_LEGADO, configuracao));

        // Assert
        relatorio.falha(entrada, CAMPO_OBRIGATORIO, "numeroPedido", falha);
        assertEquals(CAMPO_OBRIGATORIO, falha.getCodigo());
        assertEquals("numeroPedido", falha.getCaminho());
    }

    @Test
    void rejeitaPedidoComDoisIdentificadoresDoSistemaDaClinica() {
        // Arrange
        var entrada = exemplos.required("ServiceRequest").required("fhir").asObject().deepCopy();
        entrada.required("identifier").asArray().addObject()
                .put("system", "https://clinica.example/identificadores/pedidos")
                .put("value", "PED-002");

        // Act
        var falha = assertThrows(FalhaConversao.class,
                () -> motor.converter(entrada, "ServiceRequest", TO_LEGADO, configuracao));

        // Assert
        relatorio.falha(entrada, VALOR_INVALIDO, "numeroPedido", falha);
        assertEquals(VALOR_INVALIDO, falha.getCodigo());
        assertEquals("numeroPedido", falha.getCaminho());
    }

    @ParameterizedTest(name = "Observation preliminar sem resultado [{0}]")
    @EnumSource(SentidoConversao.class)
    void permiteObservacaoPreliminarSemResultado(SentidoConversao sentido) {
        // Arrange
        var fhir = observacaoFhirSemResultado("preliminary");
        var legado = observacaoLegadaSemResultado("PARCIAL");
        boolean paraFhir = sentido == TO_FHIR;
        JsonNode entrada = paraFhir ? legado : fhir;
        JsonNode esperado = paraFhir ? fhir : legado;

        // Act
        JsonNode gerado = motor.converter(entrada, "Observation", sentido, configuracao);

        // Assert
        relatorio.conversao(entrada, esperado, gerado);
        assertEquals(esperado, gerado);
    }

    @ParameterizedTest(name = "Observation final sem resultado [{0}]")
    @CsvSource({"TO_LEGADO, resultado", "TO_FHIR, valueQuantity.value"})
    void rejeitaObservacaoFinalSemResultado(SentidoConversao sentido, String caminho) {
        // Arrange
        JsonNode entrada = sentido == TO_FHIR
                ? observacaoLegadaSemResultado("LIBERADO")
                : observacaoFhirSemResultado("final");

        // Act
        var falha = assertThrows(FalhaConversao.class,
                () -> motor.converter(entrada, "Observation", sentido, configuracao));

        // Assert
        relatorio.falha(entrada, CAMPO_OBRIGATORIO, caminho, falha);
        assertEquals(CAMPO_OBRIGATORIO, falha.getCodigo());
        assertEquals(caminho, falha.getCaminho());
    }

    @Test
    void mantemParidadeEstruturalEntreDemoEFixtureDoMvpExcetoDiferencasDocumentadas() {
        assertEquals(
                configuracao.mapeamentos().stream().map(Mapeamento::recurso).toList(),
                configDemo.mapeamentos().stream().map(Mapeamento::recurso).toList());
        assertEquals(
                configuracao.dominios().stream().map(DominioValores::nome).toList(),
                configDemo.dominios().stream().map(DominioValores::nome).toList());

        for (int i = 0; i < configuracao.mapeamentos().size(); i++) {
            var mvp = configuracao.mapeamentos().get(i);
            var demo = configDemo.mapeamentos().get(i);
            compararRegrasDemoEMvp(mvp.recurso(), "toLegado", mvp.toLegado(), demo.toLegado());
            compararRegrasDemoEMvp(mvp.recurso(), "toFHIR", mvp.toFHIR(), demo.toFHIR());
        }
    }

    @Test
    void trataValueNullExplicitoEmObservationSemTransformarEmTextoNull() {
        // Arrange
        var preliminarComNulo = observacaoFhirComValorNulo("preliminary");
        var finalComNulo = observacaoFhirComValorNulo("final");
        var esperadoPreliminar = observacaoLegadaSemResultado("PARCIAL");
        var preliminarDemo = preliminarComNulo.deepCopy();
        preliminarDemo.withObject("code").withArray("coding").get(0).asObject().put("code", "EXAME-001");
        var finalDemo = finalComNulo.deepCopy();
        finalDemo.withObject("code").withArray("coding").get(0).asObject().put("code", "EXAME-001");

        // Act
        var geradoFixture = motor.converter(preliminarComNulo, "Observation", TO_LEGADO, configuracao);
        var geradoDemo = motor.converter(preliminarDemo, "Observation", TO_LEGADO, configDemo);
        var falhaFixture = assertThrows(FalhaConversao.class,
                () -> motor.converter(finalComNulo, "Observation", TO_LEGADO, configuracao));
        var falhaDemo = assertThrows(FalhaConversao.class,
                () -> motor.converter(finalDemo, "Observation", TO_LEGADO, configDemo));

        // Assert
        relatorio.conversao(preliminarComNulo, esperadoPreliminar, geradoFixture);
        assertEquals(esperadoPreliminar, geradoFixture);
        assertEquals(esperadoPreliminar, geradoDemo);
        assertEquals(CAMPO_OBRIGATORIO, falhaFixture.getCodigo());
        assertEquals("resultado", falhaFixture.getCaminho());
        assertEquals(CAMPO_OBRIGATORIO, falhaDemo.getCodigo());
        assertEquals("resultado", falhaDemo.getCaminho());
    }

    @Test
    void cenariosInvalidosDeConversaoCobremTodosOsRecursosDoMvp() {
        var recursosCobertos = cenariosInvalidosMvp().stream()
                .map(CenarioInvalidoConversao::recurso)
                .collect(toSet());

        assertEquals(ConfigValidator.RECURSOS, recursosCobertos);
    }

    @ParameterizedTest(name = "Rejeita conversão inválida de {0} [{1}] -> {2}")
    @MethodSource("casosInvalidosDeConversao")
    void rejeitaConversaoInvalidaParaCadaRecursoDoMvp(
            String recurso,
            SentidoConversao sentido,
            String caminhoEsperado,
            FalhaConversao.Codigo codigoEsperado,
            Consumer<ObjectNode> mutacao) {
        // Arrange
        String chaveEntrada = sentido == TO_LEGADO ? "fhir" : "legado";
        ObjectNode entrada = exemplos.required(recurso).required(chaveEntrada).asObject().deepCopy();
        mutacao.accept(entrada);

        // Act
        var falha = assertThrows(FalhaConversao.class,
                () -> motor.converter(entrada, recurso, sentido, configuracao));

        // Assert
        relatorio.falha(entrada, codigoEsperado, caminhoEsperado, falha);
        assertEquals(codigoEsperado, falha.getCodigo());
        assertEquals(caminhoEsperado, falha.getCaminho());
    }

    private Stream<Arguments> casosInvalidosDeConversao() {
        return cenariosInvalidosMvp().stream()
                .map(c -> Arguments.of(c.recurso(), c.sentido(), c.caminho(), c.codigo(), c.mutacao()));
    }

    private List<CenarioInvalidoConversao> cenariosInvalidosMvp() {
        return List.of(
                new CenarioInvalidoConversao(
                        "ServiceRequest", TO_LEGADO, "situacaoPedido", CAMPO_OBRIGATORIO,
                        json -> json.remove("status")),
                new CenarioInvalidoConversao(
                        "Patient", TO_LEGADO, "paciente.nome", CAMPO_OBRIGATORIO,
                        json -> json.remove("name")),
                new CenarioInvalidoConversao(
                        "Practitioner", TO_LEGADO, "profissional.nome", CAMPO_OBRIGATORIO,
                        json -> json.remove("name")),
                new CenarioInvalidoConversao(
                        "PractitionerRole", TO_LEGADO, "$.code[0].coding[0].code", CODIGO_SEM_EQUIVALENCIA,
                        json -> json.withArray("code").get(0).withArray("coding").get(0).asObject().put("code", "invalido")),
                new CenarioInvalidoConversao(
                        "Organization", TO_LEGADO, "organizacao.nome", CAMPO_OBRIGATORIO,
                        json -> json.remove("name")),
                new CenarioInvalidoConversao(
                        "DiagnosticReport", TO_LEGADO, "$.status", CODIGO_SEM_EQUIVALENCIA,
                        json -> json.put("status", "invalido")),
                new CenarioInvalidoConversao(
                        "Observation", TO_LEGADO, "codigoExame", CAMPO_OBRIGATORIO,
                        json -> json.remove("code")),
                new CenarioInvalidoConversao(
                        "Specimen", TO_LEGADO, "$.type.coding[0].code", CODIGO_SEM_EQUIVALENCIA,
                        json -> json.withObject("type").withArray("coding").get(0).asObject().put("code", "DESCONHECIDO"))
        );
    }

    private record CenarioInvalidoConversao(
            String recurso,
            SentidoConversao sentido,
            String caminho,
            FalhaConversao.Codigo codigo,
            Consumer<ObjectNode> mutacao) {
    }

    private ObjectNode observacaoFhirSemResultado(String status) {
        var observacao = exemplos.required("Observation").required("fhir").asObject().deepCopy();
        observacao.put("status", status);
        observacao.remove("valueQuantity");
        return observacao;
    }

    private ObjectNode observacaoFhirComValorNulo(String status) {
        var observacao = observacaoFhirSemResultado(status);
        observacao.putObject("valueQuantity").putNull("value");
        return observacao;
    }

    private ObjectNode observacaoLegadaSemResultado(String situacao) {
        var observacao = exemplos.required("Observation").required("legado").asObject().deepCopy();
        observacao.put("situacao", situacao);
        observacao.remove("resultado");
        observacao.remove("unidade");
        return observacao;
    }

    private Stream<Arguments> casosDeConversao() {
        return ConfigValidator.RECURSOS.stream().sorted()
                .flatMap(recurso -> {
                    var exemplo = exemplos.required(recurso);
                    var variantes = StreamSupport.stream(exemplo.path("variantes").spliterator(), false)
                            .map(variante -> Named.named(variante.required("cenario").asString(), variante));
                    return Stream.concat(Stream.of(Named.named("Cenário principal", exemplo)), variantes)
                            .flatMap(caso -> Stream.of(TO_LEGADO, TO_FHIR)
                                    .map(sentido -> Arguments.of(recurso, sentido, caso)));
                });
    }

    private Stream<Named<DominioValores>> dominiosConfigurados() {
        return configuracao.dominios().stream().map(dominio -> Named.named(dominio.nome(), dominio));
    }

    private static final Set<String> CONSTANTES_TERMINOLOGICAS_DEMO = Set.of(
            "code.coding[0].system",
            "code.coding[0].code",
            "type.coding[0].system");

    private static final Set<String> DATAS_COLETA_SPECIMEN = Set.of(
            "amostra.dataHoraColeta",
            "collection.collectedDateTime");

    private void compararRegrasDemoEMvp(
            String recurso,
            String sentido,
            List<RegraCampo> regrasMvp,
            List<RegraCampo> regrasDemo) {
        assertEquals(regrasMvp.size(), regrasDemo.size(), recurso + "." + sentido);
        for (int i = 0; i < regrasMvp.size(); i++) {
            var mvp = regrasMvp.get(i);
            var demo = regrasDemo.get(i);
            String contexto = recurso + "." + sentido + "[" + i + "] (" + mvp.getCaminhoDestino() + ")";

            assertEquals(mvp.getCaminhoOrigem(), demo.getCaminhoOrigem(), contexto);
            assertEquals(mvp.getCaminhoDestino(), demo.getCaminhoDestino(), contexto);
            assertEquals(mvp.getObrigatorio(), demo.getObrigatorio(), contexto);
            assertEquals(mvp.getCondicaoObrigatoriedade(), demo.getCondicaoObrigatoriedade(), contexto);

            if ("Specimen".equals(recurso) && DATAS_COLETA_SPECIMEN.contains(mvp.getCaminhoDestino())) {
                assertEquals(TipoConversao.TRANSFORMACAO, mvp.getTipoConversao(), contexto);
                assertEquals(TipoConversao.DIRETA, demo.getTipoConversao(), contexto);
            } else if (mvp.getTipoConversao() == TipoConversao.CONSTANTE
                    && CONSTANTES_TERMINOLOGICAS_DEMO.contains(mvp.getCaminhoDestino())) {
                assertEquals(TipoConversao.CONSTANTE, demo.getTipoConversao(), contexto);
            } else {
                assertEquals(mvp.getTipoConversao(), demo.getTipoConversao(), contexto);
                assertEquals(mvp.getParametroConversao(), demo.getParametroConversao(), contexto);
            }
        }
    }

    private String lerArquivo(String caminho) throws IOException {
        try (var arquivo = getClass().getResourceAsStream(caminho)) {
            assertNotNull(arquivo, "Arquivo sintético ausente " + caminho);
            return new String(arquivo.readAllBytes(), StandardCharsets.UTF_8);
        }
    }
}
