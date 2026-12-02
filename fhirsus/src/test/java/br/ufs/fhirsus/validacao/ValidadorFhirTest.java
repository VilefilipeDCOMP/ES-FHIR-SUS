package br.ufs.fhirsus.validacao;

import br.ufs.fhirsus.config.domain.ConfigValidator;
import ca.uhn.fhir.validation.ResultSeverityEnum;
import ca.uhn.fhir.validation.ValidationResult;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.junit.jupiter.params.provider.NullAndEmptySource;
import org.junit.jupiter.params.provider.ValueSource;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

import java.io.IOException;
import java.util.List;
import java.util.function.Consumer;
import java.util.stream.Stream;

import static java.util.stream.Collectors.toSet;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class ValidadorFhirTest {

    private final ValidadorFhir validador = new ValidadorFhir();
    private final JsonMapper jsonMapper = JsonMapper.builder().build();
    private JsonNode exemplosMvp;

    @BeforeAll
    void carregarExemplosMvp() throws IOException {
        try (var entrada = getClass().getResourceAsStream("/fixtures/exemplos-mapeamento-mvp.json")) {
            assertNotNull(entrada, "Fixture /fixtures/exemplos-mapeamento-mvp.json ausente");
            exemplosMvp = jsonMapper.readTree(entrada);
        }
    }

    @Test
    void aceitaSolicitacaoSinteticaDoMotor() {
        ValidationResult resultado = validador.validar("""
                {
                  "resourceType": "ServiceRequest",
                  "status": "active",
                  "intent": "order",
                  "subject": {"reference": "Patient/PAC-001"},
                  "identifier": [{"value": "PED-001"}],
                  "code": {"coding": [{"code": "EXAME-001"}]}
                }
                """, "ServiceRequest");

        assertTrue(resultado.isSuccessful(), resultado::toString);
    }

    @Test
    void rejeitaSolicitacaoSemCampoObrigatorio() {
        ValidationResult resultado = validador.validar("""
                {
                  "resourceType": "ServiceRequest",
                  "status": "active",
                  "intent": "order"
                }
                """, "ServiceRequest");

        assertFalse(resultado.isSuccessful());
        assertTrue(resultado.getMessages().stream()
                .anyMatch(mensagem -> mensagem.getMessage().contains("ServiceRequest.subject")), resultado::toString);
    }

    @Test
    void aceitaBundleDeEntradaDoContrato() throws IOException {
        ValidationResult resultado = validador.validar(bundleDoContrato().toString(), "Bundle");

        assertTrue(resultado.isSuccessful(), resultado::toString);
    }

    @Test
    void aceitaSolicitacaoDoContratoComoRecursoIsolado() throws IOException {
        ObjectNode solicitacao = (ObjectNode) bundleDoContrato().at("/entry/0/resource");
        ((ObjectNode) solicitacao.path("subject")).put("reference", "Patient/PAC-001");

        ValidationResult resultado = validador.validar(solicitacao.toString(), "ServiceRequest");

        assertTrue(resultado.isSuccessful(), resultado::toString);
    }

    @Test
    void rejeitaBundleComSolicitacaoSemReferenciaAoPaciente() throws IOException {
        ObjectNode bundle = bundleDoContrato();
        ObjectNode solicitacao = (ObjectNode) bundle.at("/entry/0/resource");
        solicitacao.remove("subject");

        ValidationResult resultado = validador.validar(bundle.toString(), "Bundle");

        assertFalse(resultado.isSuccessful());
        assertTrue(resultado.getMessages().stream()
                .anyMatch(mensagem -> mensagem.getMessage().contains("ServiceRequest.subject")), resultado::toString);
    }

    @Test
    void aceitaObservacaoSinteticaDoMotor() {
        ValidationResult resultado = validador.validar("""
                {
                  "resourceType": "Observation",
                  "code": {"coding": [{"system": "https://clinica.example/codigos/exames", "code": "EXAME-001"}]},
                  "status": "final",
                  "valueQuantity": {"value": 42.5}
                }
                """, "Observation");

        assertTrue(resultado.isSuccessful(), resultado::toString);
    }

    @Test
    void rejeitaTipoDiferenteDoEsperado() {
        ValidationResult resultado = validador.validar("""
                {"resourceType": "Patient"}
                """, "ServiceRequest");

        assertFalse(resultado.isSuccessful());
        assertTrue(resultado.getMessages().stream()
                .anyMatch(mensagem -> "resourceType".equals(mensagem.getLocationString())));
    }

    @ParameterizedTest
    @NullAndEmptySource
    @ValueSource(strings = {" ", "{", "[]", "null", "{\"resourceType\":\"ServiceRequest\"} {}"})
    void rejeitaCorpoQueNaoRepresentaUmRecurso(String json) {
        assertFalse(validador.validar(json, "ServiceRequest").isSuccessful());
    }

    @Test
    void coberturaEstruturalIncluiTodosOsRecursosDoMvp() {
        assertEquals(ConfigValidator.RECURSOS, exemplosMvp.propertyNames());
        var recursosInvalidos = casosInvalidosMvp().stream()
                .map(CenarioInvalidoFhir::recurso)
                .collect(toSet());
        assertEquals(ConfigValidator.RECURSOS, recursosInvalidos);
    }

    @ParameterizedTest(name = "Aceita recurso válido do MVP: {0}")
    @MethodSource("recursosDoMvp")
    void aceitaTodosOsRecursosValidosDoMvp(String recurso) {
        String json = exemplosMvp.required(recurso).required("fhir").toString();

        ValidationResult resultado = validador.validar(json, recurso);

        assertTrue(resultado.isSuccessful(), resultado::toString);
    }

    @ParameterizedTest(name = "Rejeita recurso inválido do MVP: {0}")
    @MethodSource("cenariosInvalidosDoMvp")
    void rejeitaTodosOsRecursosInvalidosDoMvp(String recurso, Consumer<ObjectNode> mutacao, String trechoEsperado) {
        ObjectNode payload = exemplosMvp.required(recurso).required("fhir").asObject().deepCopy();
        mutacao.accept(payload);

        ValidationResult resultado = validador.validar(payload.toString(), recurso);

        assertFalse(resultado.isSuccessful(), () -> "Esperava falha para " + recurso);
        assertTrue(resultado.getMessages().stream()
                        .anyMatch(m -> (m.getSeverity() == ResultSeverityEnum.ERROR
                                || m.getSeverity() == ResultSeverityEnum.FATAL)
                                && m.getMessage().contains(trechoEsperado)),
                () -> "Mensagem esperada contendo '" + trechoEsperado + "' não encontrada: " + resultado.getMessages());
    }

    private Stream<String> recursosDoMvp() {
        return ConfigValidator.RECURSOS.stream().sorted();
    }

    private Stream<Arguments> cenariosInvalidosDoMvp() {
        return casosInvalidosMvp().stream()
                .map(c -> Arguments.of(c.recurso(), c.mutacao(), c.trechoEsperado()));
    }

    private List<CenarioInvalidoFhir> casosInvalidosMvp() {
        return List.of(
                new CenarioInvalidoFhir("ServiceRequest", json -> json.remove("subject"), "ServiceRequest.subject"),
                new CenarioInvalidoFhir("Patient", json -> json.put("gender", "invalido"), "invalido"),
                new CenarioInvalidoFhir("Practitioner", json -> json.put("gender", "invalido"), "invalido"),
                new CenarioInvalidoFhir("PractitionerRole", json -> json.put("campoDesconhecido", "x"), "campoDesconhecido"),
                new CenarioInvalidoFhir("Organization", json -> json.put("campoDesconhecido", "x"), "campoDesconhecido"),
                new CenarioInvalidoFhir("DiagnosticReport", json -> json.remove("code"), "DiagnosticReport.code"),
                new CenarioInvalidoFhir("Observation", json -> json.remove("code"), "Observation.code"),
                new CenarioInvalidoFhir("Specimen", json -> json.put("status", "invalido"), "invalido")
        );
    }

    private record CenarioInvalidoFhir(String recurso, Consumer<ObjectNode> mutacao, String trechoEsperado) {
    }

    private ObjectNode bundleDoContrato() throws IOException {
        try (var entrada = getClass().getResourceAsStream("/fixtures/bundle-entrada-ct01.json")) {
            return (ObjectNode) jsonMapper.readTree(entrada);
        }
    }
}
