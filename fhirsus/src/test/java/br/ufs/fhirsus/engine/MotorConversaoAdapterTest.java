package br.ufs.fhirsus.engine;

import br.ufs.fhirsus.ConfiguracaoSinteticaTeste;
import br.ufs.fhirsus.config.service.ConfigService;
import br.ufs.fhirsus.map.FalhaConversao;
import br.ufs.fhirsus.map.MapeamentoConfig;
import br.ufs.fhirsus.map.SentidoConversao;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class MotorConversaoAdapterTest {

    private static final JsonMapper JSON = JsonMapper.builder().build();

    private ConfigService configService;
    private MotorConversaoAdapter adapter;

    @BeforeEach
    void setUp() {
        configService = mock(ConfigService.class);
        when(configService.ativaComoModelo()).thenReturn(Optional.of(ConfiguracaoSinteticaTeste.modelo()));
        adapter = new MotorConversaoAdapter(configService);
    }

    @Test
    @DisplayName("Deve converter ServiceRequest para Legado usando o MotorConversao oficial com regras sintéticas")
    void deveConverterServiceRequestParaLegadoOficial() throws Exception {
        JsonNode entrada = JSON.readTree("""
                {
                  "resourceType": "ServiceRequest",
                  "status": "active",
                  "intent": "order",
                  "subject": {"reference": "Patient/PAC-001"},
                  "identifier": [{"system": "https://clinica.example/identificadores/pedidos", "value": "PED-001"}],
                  "code": {"coding": [{"system": "http://loinc.org", "code": "2345-7"}]}
                }
                """);

        ObjectNode legado = adapter.converter(entrada, "ServiceRequest", SentidoConversao.TO_LEGADO);

        assertNotNull(legado);
        assertEquals("PED-001", legado.path("numeroPedido").asText());
        assertEquals("LAB-042", legado.path("codigoExame").asText());
        assertEquals("CLINICA_DEMO", legado.path("origem").asText());
    }

    @Test
    @DisplayName("Deve converter Observation de Legado para FHIR usando o MotorConversao oficial")
    void deveConverterObservationParaFhirOficial() throws Exception {
        JsonNode legado = JSON.readTree("""
                {"codigoExame":"LAB-042","situacao":"LIBERADO","resultado":42.5}
                """);

        ObjectNode fhir = adapter.converter(legado, "Observation", SentidoConversao.TO_FHIR);

        assertNotNull(fhir);
        assertEquals("Observation", fhir.path("resourceType").asText());
        assertEquals("final", fhir.path("status").asText());
        assertEquals("2345-7", fhir.at("/code/coding/0/code").asText());
        assertEquals("http://loinc.org", fhir.at("/code/coding/0/system").asText());
        assertEquals(42.5, fhir.at("/valueQuantity/value").asDouble());
    }

    @Test
    void deveRejeitarStatusSemEquivalenciaComExameConhecido() {
        ObjectNode item = JSON.createObjectNode()
                .put("codigoExame", "LAB-042")
                .put("situacao", "PRELIMINAR")
                .put("resultado", 42.5);

        FalhaConversao falha = assertThrows(FalhaConversao.class,
                () -> adapter.converter(item, "Observation", SentidoConversao.TO_FHIR));
        assertEquals(FalhaConversao.Codigo.CODIGO_SEM_EQUIVALENCIA, falha.getCodigo());
        assertEquals("$.situacao", falha.getCaminho());
    }

    @Test
    void deveRejeitarCodigoLocalMesmoQuandoStatusTemEquivalencia() {
        ObjectNode item = JSON.createObjectNode()
                .put("codigoExame", "LAB-LOCAL")
                .put("situacao", "LIBERADO")
                .put("resultado", 42.5);

        FalhaConversao falha = assertThrows(FalhaConversao.class,
                () -> adapter.converter(item, "Observation", SentidoConversao.TO_FHIR));
        assertEquals(FalhaConversao.Codigo.CODIGO_SEM_EQUIVALENCIA, falha.getCodigo());
        assertEquals("$.codigoExame", falha.getCaminho());
    }

    @Test
    @DisplayName("Deve aplicar as regras ativas ao DiagnosticReport")
    void deveMapearDiagnosticReportComRegrasDoMvp() throws Exception {
        JsonNode respostaLab = JSON.readTree("""
                {
                  "status_execucao": "PARCIAL",
                  "numero_protocolo_lab": "LAB-12345",
                  "conclusao": "Resultado sintético em análise."
                }
                """);

        ObjectNode report = adapter.converter(respostaLab, "DiagnosticReport", SentidoConversao.TO_FHIR);

        assertNotNull(report);
        assertEquals("DiagnosticReport", report.path("resourceType").asText());
        assertEquals("partial", report.path("status").asText());
        assertEquals("LAB-12345", report.at("/identifier/0/value").asText());
        assertEquals("11502-2", report.at("/code/coding/0/code").asText());
        assertEquals("Resultado sintético em análise.", report.path("conclusion").asText());
        assertFalse(report.has("basedOn"));
    }

    @Test
    @DisplayName("Deve propagar FalhaConversao oficial quando código não possuir equivalência no domínio")
    void devePropagarFalhaConversaoCodigoSemEquivalencia() throws Exception {
        JsonNode entrada = JSON.readTree("""
                {
                  "resourceType": "ServiceRequest",
                  "identifier": [{"system": "https://clinica.example/identificadores/pedidos", "value": "PED-999"}],
                  "code": {"coding": [{"code": "CODIGO_INEXISTENTE"}]}
                }
                """);

        FalhaConversao ex = assertThrows(FalhaConversao.class, () ->
                adapter.converter(entrada, "ServiceRequest", SentidoConversao.TO_LEGADO)
        );

        assertEquals(FalhaConversao.Codigo.CODIGO_SEM_EQUIVALENCIA, ex.getCodigo());
    }

    @Test
    @DisplayName("Deve utilizar configuração customizada ativa vinda do ConfigService (PostgreSQL)")
    void deveUtilizarConfiguracaoAtivaDoPostgres() throws Exception {
        MapeamentoConfig customConfig = JSON.readValue("""
                {
                  "mapeamentos": [
                    {
                      "recurso": "ServiceRequest",
                      "toLegado": [
                        {
                          "caminhoOrigem": "$.identifier[0].value",
                          "caminhoDestino": "pedidoCustom",
                          "tipoConversao": "DIRETA",
                          "obrigatorio": true
                        }
                      ],
                      "toFHIR": []
                    }
                  ],
                  "dominios": []
                }
                """, MapeamentoConfig.class);

        when(configService.ativaComoModelo()).thenReturn(Optional.of(customConfig));

        JsonNode entrada = JSON.readTree("""
                {
                  "resourceType": "ServiceRequest",
                  "identifier": [{"value": "PED-CUSTOM-77"}]
                }
                """);

        ObjectNode legado = adapter.converter(entrada, "ServiceRequest", SentidoConversao.TO_LEGADO);

        assertEquals("PED-CUSTOM-77", legado.path("pedidoCustom").asText());
        verify(configService, atLeastOnce()).ativaComoModelo();
    }
}
