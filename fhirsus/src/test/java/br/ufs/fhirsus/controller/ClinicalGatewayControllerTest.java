package br.ufs.fhirsus.controller;

import br.ufs.fhirsus.ConfiguracaoSinteticaTeste;
import br.ufs.fhirsus.auditoria.TentativaTransmissao;
import br.ufs.fhirsus.client.LabLegacyClient;
import br.ufs.fhirsus.engine.MotorConversaoAdapter;
import br.ufs.fhirsus.exception.GlobalExceptionHandler;
import br.ufs.fhirsus.exception.LabTimeoutException;
import br.ufs.fhirsus.exception.LabUnavailableException;
import br.ufs.fhirsus.service.ClinicalOrchestratorService;
import br.ufs.fhirsus.validator.ServiceRequestValidator;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;

import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

class ClinicalGatewayControllerTest {

    private MockMvc mockMvc;
    private LabLegacyClient labClient;
    private final ObjectMapper mapper = new ObjectMapper();

    @BeforeEach
    void setUp() {
        ServiceRequestValidator validator = new ServiceRequestValidator();
        var configService = ConfiguracaoSinteticaTeste.servicoComConfiguracaoLegadaAtiva();
        MotorConversaoAdapter engine = new MotorConversaoAdapter(configService);
        labClient = mock(LabLegacyClient.class);
        ClinicalOrchestratorService service = new ClinicalOrchestratorService(validator, engine, labClient);
        ClinicalGatewayController controller = new ClinicalGatewayController(service);

        mockMvc = MockMvcBuilders.standaloneSetup(controller)
                .defaultRequest(post("/").requestAttr(TentativaTransmissao.ATRIBUTO,
                        new TentativaTransmissao(ignorada -> {}, ignorada -> {})))
                .setControllerAdvice(new GlobalExceptionHandler())
                .build();
    }

    private ObjectNode criarRespostaLabPadrao() {
        ObjectNode resposta = mapper.createObjectNode();
        resposta.put("status_execucao", "CONCLUIDO");
        resposta.put("codigo_pedido", "PED-001");
        var itens = resposta.putArray("laudo_itens");
        ObjectNode item = itens.addObject();
        item.put("codigo_analise", "EXAME-001");
        item.put("resultado_valor", "99 mg/dL");
        item.put("observacao_tecnica", "Resultado normal");
        return resposta;
    }

    @Test
    @DisplayName("API-04: Deve processar fluxo ponta a ponta e responder com Bundle FHIR R4 (HTTP 200)")
    void deveProcessarFluxoPontaAPontaComSucesso() throws Exception {
        when(labClient.enviarPedidoLegado(any(), anyBoolean(), anyLong()))
                .thenReturn(criarRespostaLabPadrao());

        String bundleJson = """
                {
                  "resourceType": "Bundle",
                  "type": "collection",
                  "entry": [
                    {
                      "fullUrl": "urn:uuid:d24c3ced-2413-4dbd-9cd1-f389253e441e",
                      "resource": {
                        "resourceType": "ServiceRequest",
                        "identifier": [
                          {
                            "system": "https://clinica.example/identificadores/pedidos",
                            "value": "PED-001"
                          }
                        ],
                        "status": "active",
                        "intent": "order",
                        "code": {
                          "coding": [
                            {
                              "system": "https://clinica.example/codigos/exames",
                              "code": "EXAME-001"
                            }
                          ]
                        },
                        "subject": {
                          "reference": "urn:uuid:54814e57-6be4-4469-a052-7ce6aef6a1f2"
                        }
                      }
                    },
                    {
                      "fullUrl": "urn:uuid:54814e57-6be4-4469-a052-7ce6aef6a1f2",
                      "resource": {
                        "resourceType": "Patient",
                        "identifier": [
                          {
                            "system": "https://clinica.example/identificadores/pacientes",
                            "value": "PAC-001"
                          }
                        ]
                      }
                    }
                  ]
                }
                """;

        mockMvc.perform(post("/api/v1/clinical/requests")
                .contentType(MediaType.APPLICATION_JSON)
                .content(bundleJson))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.resourceType").value("Bundle"))
                .andExpect(jsonPath("$.type").value("collection"))
                .andExpect(jsonPath("$.entry[0].resource.resourceType").value("DiagnosticReport"))
                .andExpect(jsonPath("$.entry[0].resource.basedOn[0].reference").value("urn:uuid:d24c3ced-2413-4dbd-9cd1-f389253e441e"))
                .andExpect(jsonPath("$.entry[0].resource.subject.reference").value("urn:uuid:54814e57-6be4-4469-a052-7ce6aef6a1f2"))
                .andExpect(jsonPath("$.entry[1].resource.resourceType").value("Observation"))
                .andExpect(jsonPath("$.entry[1].resource.valueString").value("99 mg/dL"))
                .andExpect(jsonPath("$.entry[1].resource.subject.reference").value("urn:uuid:54814e57-6be4-4469-a052-7ce6aef6a1f2"));
    }

    @Test
    @DisplayName("API-04: Deve aceitar ServiceRequest isolado e retornar Bundle (HTTP 200)")
    void deveAceitarServiceRequestIsolado() throws Exception {
        when(labClient.enviarPedidoLegado(any(), anyBoolean(), anyLong()))
                .thenReturn(criarRespostaLabPadrao());

        String serviceRequestJson = """
                {
                  "resourceType": "ServiceRequest",
                  "id": "PED-002",
                  "code": {
                    "coding": [{ "code": "GLICEMIA-01" }]
                  }
                }
                """;

        mockMvc.perform(post("/api/v1/clinical/requests")
                .contentType("application/fhir+json")
                .content(serviceRequestJson))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.resourceType").value("Bundle"))
                .andExpect(jsonPath("$.type").value("collection"))
                .andExpect(jsonPath("$.entry[0].resource.resourceType").value("DiagnosticReport"));
    }

    @Test
    @DisplayName("API-04: Deve responder HTTP 400 com OperationOutcome para payload vazio")
    void deveRejeitarPayloadVazioComHttp400() throws Exception {
        mockMvc.perform(post("/api/v1/clinical/requests")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.resourceType").value("OperationOutcome"))
                .andExpect(jsonPath("$.issue[0].severity").value("error"))
                .andExpect(jsonPath("$.issue[0].code").value("structure"));
    }

    @Test
    @DisplayName("API-04: Deve responder HTTP 422 com OperationOutcome para recurso não suportado")
    void deveRejeitarRecursoInvalidoComHttp422() throws Exception {
        String invalidResourceJson = """
                {
                  "resourceType": "Observation",
                  "id": "obs-999"
                }
                """;

        mockMvc.perform(post("/api/v1/clinical/requests")
                .contentType(MediaType.APPLICATION_JSON)
                .content(invalidResourceJson))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.resourceType").value("OperationOutcome"))
                .andExpect(jsonPath("$.issue[0].severity").value("error"))
                .andExpect(jsonPath("$.issue[0].code").value("invalid"));
    }

    @Test
    @DisplayName("API-04: Deve responder HTTP 422 com OperationOutcome quando faltar código do exame")
    void deveRejeitarServiceRequestSemExameComHttp422() throws Exception {
        String semExameJson = """
                {
                  "resourceType": "ServiceRequest",
                  "id": "PED-003"
                }
                """;

        mockMvc.perform(post("/api/v1/clinical/requests")
                .contentType(MediaType.APPLICATION_JSON)
                .content(semExameJson))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.resourceType").value("OperationOutcome"))
                .andExpect(jsonPath("$.issue[0].expression[0]").value("ServiceRequest.code"));
    }

    @Test
    @DisplayName("API-04: Deve responder HTTP 502 com OperationOutcome quando o laboratório falhar")
    void deveResponderHttp502QuandoLabFalhar() throws Exception {
        when(labClient.enviarPedidoLegado(any(), anyBoolean(), anyLong()))
                .thenThrow(new LabUnavailableException("Sistema laboratorial indisponível no momento"));

        String serviceRequestJson = """
                {
                  "resourceType": "ServiceRequest",
                  "id": "PED-004",
                  "code": { "coding": [{ "code": "EXAME-001" }] }
                }
                """;

        mockMvc.perform(post("/api/v1/clinical/requests")
                .contentType(MediaType.APPLICATION_JSON)
                .content(serviceRequestJson))
                .andExpect(status().isBadGateway())
                .andExpect(jsonPath("$.resourceType").value("OperationOutcome"))
                .andExpect(jsonPath("$.issue[0].severity").value("error"))
                .andExpect(jsonPath("$.issue[0].code").value("transient"));
    }

    @Test
    @DisplayName("API-04: Deve responder HTTP 504 com OperationOutcome quando o laboratório der timeout")
    void deveResponderHttp504QuandoLabDerTimeout() throws Exception {
        when(labClient.enviarPedidoLegado(any(), anyBoolean(), anyLong()))
                .thenThrow(new LabTimeoutException("Tempo limite excedido ao aguardar resposta do laboratório (5000 ms)"));

        String serviceRequestJson = """
                {
                  "resourceType": "ServiceRequest",
                  "id": "PED-005",
                  "code": { "coding": [{ "code": "EXAME-001" }] }
                }
                """;

        mockMvc.perform(post("/api/v1/clinical/requests")
                .contentType(MediaType.APPLICATION_JSON)
                .content(serviceRequestJson))
                .andExpect(status().isGatewayTimeout())
                .andExpect(jsonPath("$.resourceType").value("OperationOutcome"))
                .andExpect(jsonPath("$.issue[0].severity").value("error"))
                .andExpect(jsonPath("$.issue[0].code").value("timeout"));
    }

    @Test
    @DisplayName("Issue 03: Deve responder HTTP 502 com OperationOutcome quando item do laboratório vier sem código de exame")
    void deveResponderHttp502QuandoItemDoLabVierSemCodigo() throws Exception {
        ObjectNode respostaSemCodigo = mapper.createObjectNode();
        respostaSemCodigo.put("status_execucao", "CONCLUIDO");
        respostaSemCodigo.put("codigo_pedido", "PED-001");
        respostaSemCodigo.putArray("laudo_itens").addObject().put("resultado_valor", "Reagente");
        when(labClient.enviarPedidoLegado(any(), anyBoolean(), anyLong())).thenReturn(respostaSemCodigo);

        String serviceRequestJson = """
                {
                  "resourceType": "ServiceRequest",
                  "id": "PED-006",
                  "code": { "coding": [{ "code": "EXAME-001" }] }
                }
                """;

        mockMvc.perform(post("/api/v1/clinical/requests")
                .contentType(MediaType.APPLICATION_JSON)
                .content(serviceRequestJson))
                .andExpect(status().isBadGateway())
                .andExpect(jsonPath("$.resourceType").value("OperationOutcome"))
                .andExpect(jsonPath("$.issue[0].severity").value("error"))
                .andExpect(jsonPath("$.issue[0].code").value("transient"));
    }

    @Test
    @DisplayName("Issue 03: Deve responder HTTP 400 com OperationOutcome para header numérico inválido")
    void deveResponderHttp400ComOperationOutcomeParaHeaderInvalido() throws Exception {
        mockMvc.perform(post("/api/v1/clinical/requests")
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-Simular-Delay-Lab-Ms", "nao-numerico")
                .content("{}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.resourceType").value("OperationOutcome"))
                .andExpect(jsonPath("$.issue[0].severity").value("error"))
                .andExpect(jsonPath("$.issue[0].code").value("invalid"));
    }

    @Test
    @DisplayName("Issue #64: Deve rejeitar X-Simular-Delay-Lab-Ms acima de 30000 ms com HTTP 400 OperationOutcome")
    void deveRejeitarDelaySimuladoAcimaDoTetoComHttp400() throws Exception {
        String serviceRequestJson = """
                {
                  "resourceType": "ServiceRequest",
                  "id": "PED-006",
                  "code": { "coding": [{ "code": "EXAME-001" }] }
                }
                """;

        mockMvc.perform(post("/api/v1/clinical/requests")
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-Simular-Delay-Lab-Ms", "30001")
                .content(serviceRequestJson))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.resourceType").value("OperationOutcome"))
                .andExpect(jsonPath("$.issue[0].severity").value("error"))
                .andExpect(jsonPath("$.issue[0].code").value("structure"));

        verifyNoInteractions(labClient);
    }

    @Test
    @DisplayName("Issue #64: Deve ignorar headers de simulação quando simulação estiver desabilitada")
    void deveIgnorarHeadersDeSimulacaoQuandoDesabilitada() throws Exception {
        ServiceRequestValidator validator = new ServiceRequestValidator();
        var configService = ConfiguracaoSinteticaTeste.servicoComConfiguracaoLegadaAtiva();
        MotorConversaoAdapter engine = new MotorConversaoAdapter(configService);
        LabLegacyClient clientDesabilitado = mock(LabLegacyClient.class);
        when(clientDesabilitado.enviarPedidoLegado(any(), anyBoolean(), anyLong()))
                .thenReturn(criarRespostaLabPadrao());

        ClinicalOrchestratorService service = new ClinicalOrchestratorService(validator, engine, clientDesabilitado);
        MockMvc mvcSemSimulacao = MockMvcBuilders.standaloneSetup(new ClinicalGatewayController(service, false))
                .defaultRequest(post("/").requestAttr(TentativaTransmissao.ATRIBUTO,
                        new TentativaTransmissao(ignorada -> {}, ignorada -> {})))
                .setControllerAdvice(new GlobalExceptionHandler())
                .build();

        String serviceRequestJson = """
                {
                  "resourceType": "ServiceRequest",
                  "id": "PED-007",
                  "code": { "coding": [{ "code": "EXAME-001" }] }
                }
                """;

        mvcSemSimulacao.perform(post("/api/v1/clinical/requests")
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-Simular-Falha-Lab", "true")
                .header("X-Simular-Delay-Lab-Ms", "50000")
                .content(serviceRequestJson))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.resourceType").value("Bundle"));

        verify(clientDesabilitado).enviarPedidoLegado(any(), eq(false), eq(0L));
    }
}
