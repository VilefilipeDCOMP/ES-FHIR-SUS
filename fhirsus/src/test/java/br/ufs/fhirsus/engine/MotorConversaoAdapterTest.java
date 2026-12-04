package br.ufs.fhirsus.engine;

import br.ufs.fhirsus.ConfiguracaoSinteticaTeste;
import br.ufs.fhirsus.config.domain.ConfigInvalidaException;
import br.ufs.fhirsus.config.domain.ConfigSintaxeException;
import br.ufs.fhirsus.config.domain.ErroValidacao;
import br.ufs.fhirsus.config.service.ConfigService;
import br.ufs.fhirsus.exception.ConfiguracaoConversaoIndisponivelException;
import br.ufs.fhirsus.map.FalhaConversao;
import br.ufs.fhirsus.map.MapeamentoConfig;
import br.ufs.fhirsus.map.SentidoConversao;
import jakarta.persistence.PersistenceException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.dao.QueryTimeoutException;
import org.springframework.dao.RecoverableDataAccessException;
import org.springframework.transaction.CannotCreateTransactionException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

import java.util.List;
import java.util.Optional;
import java.util.stream.Stream;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class MotorConversaoAdapterTest {

    private static final JsonMapper JSON = JsonMapper.builder().build();

    private ConfigService configService;
    private MotorConversaoAdapter adapter;
    private MapeamentoConfig configuracao;

    @BeforeEach
    void setUp() {
        configService = mock(ConfigService.class);
        configuracao = ConfiguracaoSinteticaTeste.modelo();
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

        ObjectNode legado = adapter.converter(entrada, "ServiceRequest", SentidoConversao.TO_LEGADO, configuracao);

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

        ObjectNode fhir = adapter.converter(legado, "Observation", SentidoConversao.TO_FHIR, configuracao);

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
                () -> adapter.converter(item, "Observation", SentidoConversao.TO_FHIR, configuracao));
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
                () -> adapter.converter(item, "Observation", SentidoConversao.TO_FHIR, configuracao));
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

        ObjectNode report = adapter.converter(respostaLab, "DiagnosticReport", SentidoConversao.TO_FHIR, configuracao);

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
                adapter.converter(entrada, "ServiceRequest", SentidoConversao.TO_LEGADO, configuracao)
        );

        assertEquals(FalhaConversao.Codigo.CODIGO_SEM_EQUIVALENCIA, ex.getCodigo());
    }

    @Test
    @DisplayName("Deve usar a configuração recebida sem consultar o serviço de configuração")
    void deveUtilizarConfiguracaoRecebida() throws Exception {
        MapeamentoConfig configPersonalizada = JSON.readValue("""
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

        JsonNode entrada = JSON.readTree("""
                {
                  "resourceType": "ServiceRequest",
                  "identifier": [{"value": "PED-CUSTOM-77"}]
                }
                """);

        ObjectNode legado = adapter.converter(
                entrada, "ServiceRequest", SentidoConversao.TO_LEGADO, configPersonalizada);

        assertEquals("PED-CUSTOM-77", legado.path("pedidoCustom").asText());
        verifyNoInteractions(configService);
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "[]",
            "[{\"resourceType\":\"ServiceRequest\",\"id\":\"PED-001\"}]",
            "\"escalar\"",
            "123",
            "null",
            "{\"resourceType\":\"ServiceRequest\",\"id\":[\"array\"],\"identifier\":\"texto\",\"code\":\"texto\"}",
            "{\"resourceType\":\"ServiceRequest\",\"code\":[\"array\"]}",
            "{\"resourceType\":\"ServiceRequest\",\"code\":{\"coding\":[\"nao-objeto\",123,null],\"text\":[\"nao-string\"]}}"
    })
    @DisplayName("Não deve lançar ClassCastException em normalizarPayload para entradas não-objeto ou malformadas")
    void naoDeveLancarClassCastExceptionParaEntradasNaoObjetoOuMalformadas(String jsonInvalido) {
        JsonNode entrada = JSON.readTree(jsonInvalido);

        assertThrows(FalhaConversao.class,
                () -> adapter.converter(entrada, "ServiceRequest", SentidoConversao.TO_LEGADO, configuracao));
    }

    @Test
    @DisplayName("Deve usar fallback de id com system da clínica quando ServiceRequest não tiver identifier válido")
    void deveUsarFallbackDeIdComSystemDaClinicaQuandoNaoHouverIdentifierValido() {
        JsonNode entrada = JSON.readTree("""
                {
                  "resourceType": "ServiceRequest",
                  "id": "PED-ID-001",
                  "status": "active",
                  "intent": "order",
                  "subject": {"reference": "Patient/PAC-001"},
                  "identifier": [{"system": "https://clinica.example/identificadores/pedidos"}, {"value": "  "}],
                  "code": {"coding": [{"system": "http://loinc.org", "code": "2345-7"}]}
                }
                """);

        ObjectNode legado = adapter.converter(entrada, "ServiceRequest", SentidoConversao.TO_LEGADO, configuracao);

        assertEquals("PED-ID-001", legado.path("numeroPedido").asText());
        assertEquals("LAB-042", legado.path("codigoExame").asText());
    }

    @Test
    @DisplayName("Não deve mascarar identifier de outro system usando id como fallback silencioso")
    void naoDeveMascararIdentifierDeOutroSistemaUsandoId() {
        JsonNode entrada = JSON.readTree("""
                {
                  "resourceType": "ServiceRequest",
                  "id": "PED-ID-001",
                  "status": "active",
                  "intent": "order",
                  "subject": {"reference": "Patient/PAC-001"},
                  "identifier": [{"system": "https://clinica.example/identificadores/externos", "value": "EXT-999"}],
                  "code": {"coding": [{"system": "http://loinc.org", "code": "2345-7"}]}
                }
                """);

        FalhaConversao falha = assertThrows(FalhaConversao.class,
                () -> adapter.converter(entrada, "ServiceRequest", SentidoConversao.TO_LEGADO, configuracao));

        assertEquals(FalhaConversao.Codigo.CAMPO_OBRIGATORIO, falha.getCodigo());
        assertEquals("numeroPedido", falha.getCaminho());
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "{\"text\":\"2345-7\"}",
            "{\"coding\":[],\"text\":\"2345-7\"}",
            "{\"coding\":[{\"system\":\"http://loinc.org\"},{\"code\":\"  \"}],\"text\":\"2345-7\"}",
            "{\"coding\":[\"nao-objeto\",null],\"text\":\"2345-7\"}"
    })
    @DisplayName("Deve usar code.text com segurança quando coding for ausente, vazio, incompleto ou não-objeto")
    void deveUsarCodeTextQuandoCodingNaoTiverCodigoValido(String codeJson) {
        JsonNode entrada = JSON.readTree("""
                {
                  "resourceType": "ServiceRequest",
                  "status": "active",
                  "intent": "order",
                  "subject": {"reference": "Patient/PAC-001"},
                  "identifier": [{"system": "https://clinica.example/identificadores/pedidos", "value": "PED-001"}],
                  "code": %s
                }
                """.formatted(codeJson));

        ObjectNode legado = adapter.converter(entrada, "ServiceRequest", SentidoConversao.TO_LEGADO, configuracao);

        assertEquals("PED-001", legado.path("numeroPedido").asText());
        assertEquals("LAB-042", legado.path("codigoExame").asText());
    }

    @Test
    @DisplayName("Deve priorizar coding válido após itens incompletos sem sobrescrever com code.text")
    void devePriorizarCodingValidoAposItemIncompletoSemSobrescreverComCodeText() {
        JsonNode entrada = JSON.readTree("""
                {
                  "resourceType": "ServiceRequest",
                  "status": "active",
                  "intent": "order",
                  "subject": {"reference": "Patient/PAC-001"},
                  "identifier": [
                    null,
                    {"system": "https://clinica.example/identificadores/externos"},
                    {"system": "https://clinica.example/identificadores/pedidos", "value": "PED-MULTI-01"}
                  ],
                  "code": {
                    "coding": [
                      {"system": "http://loinc.org"},
                      "nao-objeto",
                      {"system": "http://loinc.org", "code": "2345-7"}
                    ],
                    "text": "Glicemia em jejum"
                  }
                }
                """);

        ObjectNode legado = adapter.converter(entrada, "ServiceRequest", SentidoConversao.TO_LEGADO, configuracao);

        assertEquals("PED-MULTI-01", legado.path("numeroPedido").asText());
        assertEquals("LAB-042", legado.path("codigoExame").asText());
    }

    @Test
    @DisplayName("Deve converter cada requisição com a configuração já obtida")
    void deveConverterComAConfiguracaoFixadaPorRequisicao() throws Exception {
        MapeamentoConfig v1 = JSON.readValue("""
                {
                  "mapeamentos": [{
                    "recurso": "ServiceRequest",
                    "toLegado": [{"caminhoOrigem": "$.identifier[0].value", "caminhoDestino": "pedidoV1", "tipoConversao": "DIRETA", "obrigatorio": true}],
                    "toFHIR": []
                  }],
                  "dominios": []
                }
                """, MapeamentoConfig.class);
        MapeamentoConfig v2 = JSON.readValue("""
                {
                  "mapeamentos": [{
                    "recurso": "ServiceRequest",
                    "toLegado": [{"caminhoOrigem": "$.identifier[0].value", "caminhoDestino": "pedidoV2", "tipoConversao": "DIRETA", "obrigatorio": true}],
                    "toFHIR": []
                  }],
                  "dominios": []
                }
                """, MapeamentoConfig.class);

        JsonNode entrada = JSON.readTree("""
                {"resourceType": "ServiceRequest", "identifier": [{"value": "PED-900"}]}
                """);

        when(configService.ativaComoModelo()).thenReturn(Optional.of(v1));
        var configuracaoV1 = adapter.obterConfiguracaoAtiva();
        when(configService.ativaComoModelo()).thenReturn(Optional.of(v2));
        var configuracaoV2 = adapter.obterConfiguracaoAtiva();

        ObjectNode res1 = adapter.converter(entrada, "ServiceRequest", SentidoConversao.TO_LEGADO, configuracaoV1);
        assertEquals("PED-900", res1.path("pedidoV1").asText());
        assertFalse(res1.has("pedidoV2"));

        ObjectNode res2 = adapter.converter(entrada, "ServiceRequest", SentidoConversao.TO_LEGADO, configuracaoV2);
        assertEquals("PED-900", res2.path("pedidoV2").asText());
        assertFalse(res2.has("pedidoV1"));
        verify(configService, times(2)).ativaComoModelo();
    }

    @ParameterizedTest
    @MethodSource("falhasPersistencia")
    @DisplayName("Deve traduzir falhas amplas de banco, transação e JPA para BANCO_INDISPONIVEL sem vazar detalhes internos")
    void deveTraduzirFalhasDePersistenciaParaBancoIndisponivel(RuntimeException erroBanco) {
        when(configService.ativaComoModelo()).thenThrow(erroBanco);

        ConfiguracaoConversaoIndisponivelException falha = assertThrows(
                ConfiguracaoConversaoIndisponivelException.class,
                () -> adapter.obterConfiguracaoAtiva());

        assertEquals(ConfiguracaoConversaoIndisponivelException.Motivo.BANCO_INDISPONIVEL, falha.getMotivo());
        assertFalse(falha.getMessage().contains("segredo-sql"));
        assertSame(erroBanco, falha.getCause());
    }

    private static Stream<RuntimeException> falhasPersistencia() {
        return Stream.of(
                new DataAccessResourceFailureException("segredo-sql conexao recusada"),
                new QueryTimeoutException("segredo-sql timeout de consulta"),
                new RecoverableDataAccessException("segredo-sql falha recuperavel"),
                new CannotCreateTransactionException("segredo-sql falha ao abrir transacao"),
                new PersistenceException("segredo-sql erro jpa")
        );
    }

    @ParameterizedTest
    @MethodSource("falhasParseConfiguracao")
    @DisplayName("Deve traduzir falhas de parse ou validade da configuração ativa para CONFIG_ATIVA_INVALIDA sem vazar detalhes")
    void deveTraduzirFalhasDeParseParaConfiguracaoAtivaInvalida(RuntimeException erroConfig) {
        when(configService.ativaComoModelo()).thenThrow(erroConfig);

        ConfiguracaoConversaoIndisponivelException falha = assertThrows(
                ConfiguracaoConversaoIndisponivelException.class,
                () -> adapter.obterConfiguracaoAtiva());

        assertEquals(ConfiguracaoConversaoIndisponivelException.Motivo.CONFIG_ATIVA_INVALIDA, falha.getMotivo());
        assertFalse(falha.getMessage().contains("json-interno"));
        assertSame(erroConfig, falha.getCause());
    }

    private static Stream<RuntimeException> falhasParseConfiguracao() {
        return Stream.of(
                new ConfigSintaxeException("Erro de JSON: json-interno inesperado", new RuntimeException("causa")),
                new ConfigInvalidaException(List.of(new ErroValidacao("mapeamentos", "json-interno invalido")))
        );
    }

    @Test
    @DisplayName("Deve lançar SEM_CONFIG_ATIVA quando não houver configuração ativa no banco")
    void deveLancarSemConfigAtivaQuandoOptionalVazio() {
        when(configService.ativaComoModelo()).thenReturn(Optional.empty());

        ConfiguracaoConversaoIndisponivelException falha = assertThrows(
                ConfiguracaoConversaoIndisponivelException.class,
                () -> adapter.obterConfiguracaoAtiva());

        assertEquals(ConfiguracaoConversaoIndisponivelException.Motivo.SEM_CONFIG_ATIVA, falha.getMotivo());
    }
}
