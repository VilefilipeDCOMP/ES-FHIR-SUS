package br.ufs.fhirsus.controller;

import br.ufs.fhirsus.ConfiguracaoSinteticaTeste;
import br.ufs.fhirsus.client.LabLegacyClient;
import br.ufs.fhirsus.config.service.ConfigService;
import br.ufs.fhirsus.engine.MotorConversaoAdapter;
import br.ufs.fhirsus.exception.LabTimeoutException;
import br.ufs.fhirsus.exception.LabUnavailableException;
import br.ufs.fhirsus.map.SentidoConversao;
import br.ufs.fhirsus.validacao.ValidadorFhir;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;

import java.io.InputStream;
import java.util.Optional;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;
import static org.hamcrest.Matchers.startsWith;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
class ClinicalGatewayIntegrationTest {

    private static final String CODIGO_LOINC_MAPEADO = "2345-7";

    @Autowired WebApplicationContext context;
    @Autowired ValidadorFhir validador;
    @MockitoBean LabLegacyClient labClient;
    @MockitoBean ConfigService configService;
    @MockitoSpyBean MotorConversaoAdapter motor;
    private final ObjectMapper mapper = new ObjectMapper();
    private MockMvc mvc;

    @BeforeEach
    void configurar() {
        mvc = MockMvcBuilders.webAppContextSetup(context).build();
        when(configService.ativaComoModelo()).thenReturn(Optional.of(ConfiguracaoSinteticaTeste.modelo()));
    }

    @Test
    void deveRejeitarPedidoSemConfiguracaoAtivaEAceitarAposAtivacao() throws Exception {
        when(configService.ativaComoModelo()).thenReturn(Optional.empty());

        var resposta = verificarOperationOutcome(pedido(CODIGO_LOINC_MAPEADO), 503, "processing")
                .andExpect(jsonPath("$.issue[0].diagnostics", startsWith("[SEM_CONFIG_ATIVA]")))
                .andReturn().getResponse();
        assertTrue(validador.validar(resposta.getContentAsString(), "OperationOutcome").isSuccessful());
        verifyNoInteractions(labClient);

        when(configService.ativaComoModelo()).thenReturn(Optional.of(ConfiguracaoSinteticaTeste.modelo()));
        verificarFluxoValidoComConfiguracaoAtiva();
    }

    @Test
    void deveRejeitarPedidoComBancoIndisponivelERecuperarNaProximaRequisicao() throws Exception {
        when(configService.ativaComoModelo())
                .thenThrow(new DataAccessResourceFailureException("detalhe interno da conexão"))
                .thenReturn(Optional.of(ConfiguracaoSinteticaTeste.modelo()));

        var resposta = verificarOperationOutcome(pedido(CODIGO_LOINC_MAPEADO), 503, "transient")
                .andExpect(jsonPath("$.issue[0].diagnostics", startsWith("[BANCO_INDISPONIVEL]")))
                .andExpect(jsonPath("$.issue[0].diagnostics", not(containsString("detalhe interno"))))
                .andReturn().getResponse();
        assertTrue(validador.validar(resposta.getContentAsString(), "OperationOutcome").isSuccessful());
        verifyNoInteractions(labClient);

        verificarFluxoValidoComConfiguracaoAtiva();
    }

    @ParameterizedTest
    @ValueSource(strings = {"718-7", "4548-4", "6690-2", "2085-9"})
    void deveRejeitarExameSemEquivalenciaAntesDeChamarLaboratorio(String codigo) throws Exception {
        var resposta = verificarOperationOutcome(pedido(codigo), 422, "not-supported")
                .andExpect(jsonPath("$.issue[0].diagnostics", containsString("CODIGO_SEM_EQUIVALENCIA")))
                .andExpect(jsonPath("$.issue[0].expression").doesNotExist())
                .andReturn().getResponse();

        var resultado = validador.validar(resposta.getContentAsString(), "OperationOutcome");
        assertTrue(resultado.isSuccessful(), () -> resultado.getMessages().toString());
        verifyNoInteractions(labClient);

        verificarFluxoValidoComConfiguracaoAtiva();
    }

    @Test
    void deveRejeitarCodigoLaboratorialSemEquivalenciaERecuperarNaProximaRequisicao() throws Exception {
        when(labClient.enviarPedidoLegado(any(), anyBoolean(), anyLong()))
                .thenReturn(mapper.readTree("""
                        {
                          "status_execucao":"CONCLUIDO",
                          "numero_protocolo_lab":"LAB-PROT-001",
                          "laudo_itens":[{"codigoExame":"LAB-LOCAL","situacao":"LIBERADO","resultado":42.5}]
                        }
                        """));

        verificarOperationOutcome(pedido(CODIGO_LOINC_MAPEADO), 422, "not-supported")
                .andExpect(jsonPath("$.issue[0].diagnostics", containsString("CODIGO_SEM_EQUIVALENCIA")))
                .andExpect(jsonPath("$.entry").doesNotExist());
        verify(labClient).enviarPedidoLegado(any(), anyBoolean(), anyLong());

        simularResultadoLaboratorio();
        enviar(pedido(CODIGO_LOINC_MAPEADO))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.entry[1].resource.code.coding[0].code").value(CODIGO_LOINC_MAPEADO));
    }

    @Test
    void deveUsarOperationOutcomeNasFalhasDeEntrada() throws Exception {
        verificarOperationOutcome("{}", 400, "structure");

        verificarOperationOutcome("""
                {"resourceType":"Bundle","type":"collection"}
                """, 422, "required")
                .andExpect(jsonPath("$.issue[0].expression[0]").value("Bundle.entry"));

        verifyNoInteractions(labClient);
    }

    @Test
    void deveRejeitarJsonMalformado() throws Exception {
        verificarOperationOutcome("{\"resourceType\":", 400, "structure")
                .andExpect(jsonPath("$.issue[0].expression[0]").value("request.body"));
        verifyNoInteractions(labClient);
    }

    @Test
    void deveRejeitarRecursoSemResourceType() throws Exception {
        ObjectNode pedido = (ObjectNode) mapper.readTree(pedido(CODIGO_LOINC_MAPEADO));
        pedido.remove("resourceType");
        verificarOperationOutcome(pedido.toString(), 400, "required")
                .andExpect(jsonPath("$.issue[0].expression[0]").value("resourceType"));
        verifyNoInteractions(labClient);
    }

    @Test
    void deveRejeitarServiceRequestSemIntent() throws Exception {
        ObjectNode pedido = (ObjectNode) mapper.readTree(pedido(CODIGO_LOINC_MAPEADO));
        pedido.remove("intent");
        verificarOperationOutcome(pedido.toString(), 400, "structure")
                .andExpect(jsonPath("$.issue[0].diagnostics", containsString("ServiceRequest.intent")))
                .andExpect(jsonPath("$.issue[0].expression[0]", startsWith("ServiceRequest")));
        verifyNoInteractions(labClient);
    }

    @Test
    void deveUsarOperationOutcomeNasFalhasDeComunicacaoComLaboratorio() throws Exception {
        when(labClient.enviarPedidoLegado(any(), anyBoolean(), anyLong()))
                .thenThrow(new LabTimeoutException("Timeout no laboratório"),
                        new LabUnavailableException("Laboratório indisponível"));

        String pedido = pedido(CODIGO_LOINC_MAPEADO);
        verificarOperationOutcome(pedido, 504, "timeout")
                .andExpect(jsonPath("$.issue[0].expression[0]").value("lab.remote"));

        verificarOperationOutcome(pedido, 502, "transient")
                .andExpect(jsonPath("$.issue[0].expression[0]").value("lab.remote"));
    }

    @Test
    void deveResponderHttp502ComOperationOutcomeQuandoItemDoLaboratorioVierSemCodigo() throws Exception {
        when(labClient.enviarPedidoLegado(any(), anyBoolean(), anyLong()))
                .thenReturn(mapper.readTree("""
                        {
                          "status_execucao":"CONCLUIDO",
                          "numero_protocolo_lab":"LAB-PROT-002",
                          "laudo_itens":[{"situacao":"LIBERADO","resultado":42.5}]
                        }
                        """));

        var resposta = verificarOperationOutcome(pedido(CODIGO_LOINC_MAPEADO), 502, "transient")
                .andExpect(jsonPath("$.issue[0].expression[0]").value("lab.remote"))
                .andExpect(jsonPath("$.entry").doesNotExist())
                .andReturn().getResponse();

        var resultado = validador.validar(resposta.getContentAsString(), "OperationOutcome");
        assertTrue(resultado.isSuccessful(), () -> resultado.getMessages().toString());
    }

    @Test
    void deveResponderHttp415ComOperationOutcomeParaContentTypeNaoSuportado() throws Exception {
        var resposta = mvc.perform(post("/api/v1/clinical/requests")
                        .contentType(MediaType.TEXT_PLAIN)
                        .accept("application/fhir+json")
                        .content("conteudo texto puro"))
                .andExpect(status().isUnsupportedMediaType())
                .andExpect(content().contentTypeCompatibleWith("application/fhir+json"))
                .andExpect(jsonPath("$.resourceType").value("OperationOutcome"))
                .andExpect(jsonPath("$.issue[0].severity").value("error"))
                .andExpect(jsonPath("$.issue[0].code").value("not-supported"))
                .andExpect(jsonPath("$.issue[0].diagnostics").isNotEmpty())
                .andReturn().getResponse();

        var resultado = validador.validar(resposta.getContentAsString(), "OperationOutcome");
        assertTrue(resultado.isSuccessful(), () -> resultado.getMessages().toString());
        verifyNoInteractions(labClient);
    }

    @Test
    void deveResponderHttp400ComOperationOutcomeParaCabecalhoComTipoInvalido() throws Exception {
        var resposta = mvc.perform(post("/api/v1/clinical/requests")
                        .contentType("application/fhir+json")
                        .accept("application/fhir+json")
                        .header("X-Simular-Delay-Lab-Ms", "nao-numerico")
                        .content(pedido(CODIGO_LOINC_MAPEADO)))
                .andExpect(status().isBadRequest())
                .andExpect(content().contentTypeCompatibleWith("application/fhir+json"))
                .andExpect(jsonPath("$.resourceType").value("OperationOutcome"))
                .andExpect(jsonPath("$.issue[0].severity").value("error"))
                .andExpect(jsonPath("$.issue[0].code").value("invalid"))
                .andExpect(jsonPath("$.issue[0].diagnostics").isNotEmpty())
                .andReturn().getResponse();

        var resultado = validador.validar(resposta.getContentAsString(), "OperationOutcome");
        assertTrue(resultado.isSuccessful(), () -> resultado.getMessages().toString());
        verifyNoInteractions(labClient);
    }

    @Test
    void deveResponderHttp500ComOperationOutcomeParaExcecaoNaoMapeadaSemVazarDetalhes() throws Exception {
        when(labClient.enviarPedidoLegado(any(), anyBoolean(), anyLong()))
                .thenThrow(new IllegalStateException("falha interna sensivel jdbc://banco/segredo"));

        var resposta = verificarOperationOutcome(pedido(CODIGO_LOINC_MAPEADO), 500, "exception")
                .andExpect(jsonPath("$.issue[0].diagnostics", not(containsString("jdbc://"))))
                .andExpect(jsonPath("$.issue[0].diagnostics", not(containsString("segredo"))))
                .andExpect(jsonPath("$.entry").doesNotExist())
                .andReturn().getResponse();

        var resultado = validador.validar(resposta.getContentAsString(), "OperationOutcome");
        assertTrue(resultado.isSuccessful(), () -> resultado.getMessages().toString());
    }

    @Test
    void deveRejeitarLaudoSemStatus() throws Exception {
        simularResultadoLaboratorio();
        doAnswer(chamada -> {
            ObjectNode laudo = (ObjectNode) chamada.callRealMethod();
            laudo.remove("status");
            return laudo;
        }).when(motor).converter(any(), eq("DiagnosticReport"), eq(SentidoConversao.TO_FHIR), any());

        var resposta = verificarOperationOutcome(pedido(CODIGO_LOINC_MAPEADO), 500, "exception")
                .andExpect(jsonPath("$.issue[0].diagnostics", containsString("DiagnosticReport.status")))
                .andExpect(jsonPath("$.issue[0].expression[0]", startsWith("Bundle")))
                .andExpect(jsonPath("$.entry").doesNotExist())
                .andReturn().getResponse();

        var resultado = validador.validar(resposta.getContentAsString(), "OperationOutcome");
        assertTrue(resultado.isSuccessful(), () -> resultado.getMessages().toString());
    }

    @Test
    void deveCorrelacionarBasedOnComIdentificadorValidoQuandoPrimeiroItemForIncompleto() throws Exception {
        simularResultadoLaboratorio();
        ObjectNode pedido = (ObjectNode) mapper.readTree(pedido(CODIGO_LOINC_MAPEADO));
        pedido.remove("id");
        var identifiers = pedido.putArray("identifier");
        identifiers.addObject().put("system", "https://external.example");
        identifiers.addObject()
                .put("system", "https://clinica.example/identificadores/pedidos")
                .put("value", "PED-001");

        var resposta = enviar(pedido.toString())
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.entry[0].resource.resourceType").value("DiagnosticReport"))
                .andExpect(jsonPath("$.entry[0].resource.basedOn[0].reference").doesNotExist())
                .andExpect(jsonPath("$.entry[0].resource.basedOn[0].identifier.system")
                        .value("https://clinica.example/identificadores/pedidos"))
                .andExpect(jsonPath("$.entry[0].resource.basedOn[0].identifier.value").value("PED-001"))
                .andReturn().getResponse();

        verify(labClient).enviarPedidoLegado(
                argThat(legado -> "PED-001".equals(legado.path("numeroPedido").asText())),
                anyBoolean(),
                anyLong());
        var validacao = validador.validar(resposta.getContentAsString(), "Bundle");
        assertTrue(validacao.isSuccessful(), () -> validacao.getMessages().toString());
    }

    private void verificarFluxoValidoComConfiguracaoAtiva() throws Exception {
        simularResultadoLaboratorio();
        var resposta = enviar(pedido(CODIGO_LOINC_MAPEADO))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.resourceType").value("Bundle"))
                .andExpect(jsonPath("$.entry[1].resource.code.coding[0].system").value("http://loinc.org"))
                .andExpect(jsonPath("$.entry[1].resource.code.coding[0].code").value(CODIGO_LOINC_MAPEADO))
                .andExpect(jsonPath("$.entry[1].resource.valueQuantity.value").value(92.4))
                .andReturn().getResponse();
        var resultado = validador.validar(resposta.getContentAsString(), "Bundle");
        assertTrue(resultado.isSuccessful(), () -> resultado.getMessages().toString());
        verify(labClient).enviarPedidoLegado(
                argThat(pedido -> "LAB-042".equals(pedido.path("codigoExame").asText())), anyBoolean(), anyLong());
    }

    private void simularResultadoLaboratorio() {
        when(labClient.enviarPedidoLegado(any(), anyBoolean(), anyLong())).thenAnswer(chamada -> {
            ObjectNode pedido = chamada.getArgument(0);
            ObjectNode resposta = mapper.createObjectNode()
                    .put("status_execucao", "CONCLUIDO")
                    .put("numero_protocolo_lab", "LAB-PROT-001");
            resposta.putArray("laudo_itens").addObject()
                    .put("codigoExame", pedido.path("codigoExame").asText())
                    .put("situacao", "LIBERADO")
                    .put("resultado", 92.4)
                    .put("unidade", "mg/dL");
            return resposta;
        });
    }

    private ResultActions verificarOperationOutcome(String pedido, int http, String codigo) throws Exception {
        return enviar(pedido)
                .andExpect(status().is(http))
                .andExpect(content().contentTypeCompatibleWith("application/fhir+json"))
                .andExpect(jsonPath("$.resourceType").value("OperationOutcome"))
                .andExpect(jsonPath("$.issue[0].severity").value("error"))
                .andExpect(jsonPath("$.issue[0].code").value(codigo))
                .andExpect(jsonPath("$.issue[0].diagnostics").isNotEmpty());
    }

    private ResultActions enviar(String pedido) throws Exception {
        return mvc.perform(post("/api/v1/clinical/requests")
                .contentType("application/fhir+json")
                .accept("application/fhir+json")
                .content(pedido));
    }

    private String pedido(String codigoExame) throws Exception {
        try (InputStream entrada = getClass().getResourceAsStream("/fixtures/solicitacao-servicerequest-isolado.json")) {
            ObjectNode pedido = (ObjectNode) mapper.readTree(entrada);
            ((ObjectNode) pedido.at("/code/coding/0"))
                    .put("system", "http://loinc.org")
                    .put("code", codigoExame);
            return pedido.toString();
        }
    }
}
