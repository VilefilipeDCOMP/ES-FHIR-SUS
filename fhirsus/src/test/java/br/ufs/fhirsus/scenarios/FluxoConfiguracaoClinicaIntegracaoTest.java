package br.ufs.fhirsus.scenarios;

import br.ufs.fhirsus.ConfiguracaoSinteticaTeste;
import br.ufs.fhirsus.client.LabClientProperties;
import br.ufs.fhirsus.client.LabLegacyClient;
import br.ufs.fhirsus.config.entity.PapelUsuario;
import br.ufs.fhirsus.config.entity.UsuarioEntity;
import br.ufs.fhirsus.config.repository.AuditoriaMapeamentoRepository;
import br.ufs.fhirsus.config.repository.ConfigVersaoRepository;
import br.ufs.fhirsus.config.repository.UsuarioRepository;
import br.ufs.fhirsus.validacao.ValidadorFhir;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.core.io.ClassPathResource;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.mockito.ArgumentCaptor;
import org.springframework.security.crypto.password.PasswordEncoder;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

import java.io.IOException;
import java.net.CookieManager;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.Base64;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = "server.address=127.0.0.1")
class FluxoConfiguracaoClinicaIntegracaoTest {

    private static final String JSON_MEDIA_TYPE = "application/json";
    private static final String FHIR_JSON = "application/fhir+json";
    private static final String LOGIN_TESTE = "admin-fluxo";
    private static final String SENHA_TESTE = "senha-sintetica-fluxo";
    private static final String AUTORIZACAO = "Basic " + Base64.getEncoder().encodeToString(
            (LOGIN_TESTE + ":" + SENHA_TESTE).getBytes(StandardCharsets.UTF_8));

    @LocalServerPort
    private int porta;

    @Autowired
    private LabClientProperties laboratorio;

    @MockitoSpyBean
    private LabLegacyClient labClient;

    @Autowired
    private ConfigVersaoRepository configRepo;

    @Autowired
    private AuditoriaMapeamentoRepository auditoriaRepo;

    @Autowired
    private UsuarioRepository usuarioRepo;

    @Autowired
    private PasswordEncoder encoder;

    @Autowired
    private ValidadorFhir validador;

    private final HttpClient cliente = HttpClient.newBuilder().cookieHandler(new CookieManager()).build();
    private final JsonMapper json = JsonMapper.builder().build();
    private UsuarioEntity administrador;
    private String csrf;

    @BeforeEach
    void prepararAmbienteIsolado() throws Exception {
        auditoriaRepo.deleteAll();
        configRepo.deleteAll();
        administrador = usuarioRepo.save(new UsuarioEntity(
                LOGIN_TESTE, encoder.encode(SENHA_TESTE), PapelUsuario.ADMINISTRADOR, true));
        HttpResponse<String> autenticacao = get("/api/auth/me");
        assertThat(autenticacao.statusCode()).isEqualTo(200);
        csrf = autenticacao.headers().firstValue("X-XSRF-TOKEN").orElseThrow();
        laboratorio.setBaseUrl(urlLocal() + "/mock/lab");
    }

    @AfterEach
    void limparBancoEmMemoria() {
        auditoriaRepo.deleteAll();
        configRepo.deleteAll();
        if (administrador != null) {
            usuarioRepo.delete(administrador);
        }
    }

    @Test
    void deveAplicarConfiguracaoAtivaPersistidaEAtualizarFluxoClinicoNaTrocaDeVersao() throws Exception {
        HttpResponse<String> inicial = get("/api/config/ativa");
        assertThat(inicial.statusCode()).isEqualTo(404);
        assertThat(json.readTree(inicial.body()).path("erro").asText()).isEqualTo("SEM_CONFIG_ATIVA");

        HttpResponse<String> semConfiguracao = postJson(
                "/api/v1/clinical/requests", pedidoComExame("EXAME-001"), FHIR_JSON);
        assertThat(semConfiguracao.statusCode()).isEqualTo(503);
        JsonNode outcome = json.readTree(semConfiguracao.body());
        assertThat(outcome.path("resourceType").asText()).isEqualTo("OperationOutcome");
        assertThat(outcome.at("/issue/0/diagnostics").asText()).startsWith("[SEM_CONFIG_ATIVA]");

        String configV1 = configuracaoSintetica("EXAME-CI-01", "EXAME-CI-V1");
        HttpResponse<String> validacao = postJson("/api/config/validar", configV1, JSON_MEDIA_TYPE);
        assertThat(validacao.statusCode()).isEqualTo(200);
        assertThat(json.readTree(validacao.body()).path("valida").asBoolean()).isTrue();

        HttpResponse<String> salvamentoV1 = postJson("/api/config", configV1, JSON_MEDIA_TYPE);
        assertThat(salvamentoV1.statusCode()).isEqualTo(201);
        JsonNode bodyV1 = json.readTree(salvamentoV1.body());
        assertThat(bodyV1.path("versao").asInt()).isEqualTo(1);
        assertThat(bodyV1.path("ativa").asBoolean()).isTrue();

        HttpResponse<String> respostaClinicaV1 = postJson(
                "/api/v1/clinical/requests", pedidoComExame("EXAME-CI-01"), FHIR_JSON);
        verificarBundleComCodigoObservacao(respostaClinicaV1, "EXAME-CI-V1");

        String configV2 = configuracaoSintetica("EXAME-CI-01", "EXAME-CI-V2");
        HttpResponse<String> salvamentoV2 = postJson("/api/config", configV2, JSON_MEDIA_TYPE);
        assertThat(salvamentoV2.statusCode()).isEqualTo(201);
        assertThat(json.readTree(salvamentoV2.body()).path("versao").asInt()).isEqualTo(2);

        HttpResponse<String> auditoria = get("/api/auditoria");
        assertThat(auditoria.statusCode()).isEqualTo(200);
        JsonNode registros = json.readTree(auditoria.body());
        assertThat(registros.size()).isEqualTo(2);
        assertThat(registros.get(0).path("versaoAtual").asInt()).isEqualTo(2);
        assertThat(registros.get(0).path("versaoAnterior").asInt()).isEqualTo(1);

        HttpResponse<String> respostaClinicaV2 = postJson(
                "/api/v1/clinical/requests", pedidoComExame("EXAME-CI-01"), FHIR_JSON);
        verificarBundleComCodigoObservacao(respostaClinicaV2, "EXAME-CI-V2");
    }

    @Test
    void deveUsarAMesmaVersaoDuranteATrocaDeConfiguracao() throws Exception {
        String versaoA = configuracaoMvpComVersao("LAB-042", "Versão A");
        String versaoB = configuracaoMvpComVersao("LAB-142", "Versão B");
        assertThat(ativarConfiguracao(versaoA)).isEqualTo(1);

        var chegouAoLaboratorio = new CountDownLatch(1);
        var liberarResultado = new CountDownLatch(1);
        doAnswer(chamada -> {
            chegouAoLaboratorio.countDown();
            assertThat(liberarResultado.await(30, TimeUnit.SECONDS))
                    .as("A versão B deve ser ativada antes da resposta do laboratório")
                    .isTrue();
            return resultadoSintetico(chamada.getArgument(0));
        }).doAnswer(chamada -> resultadoSintetico(chamada.getArgument(0)))
                .when(labClient).enviarPedidoLegado(any(), anyBoolean(), anyLong());

        String pedido = json.readTree(ConfiguracaoSinteticaTeste.exemplos())
                .at("/ServiceRequest/fhir").toString();
        String endpointClinico = "/api/v1/clinical/requests";
        var primeira = cliente.sendAsync(requisicaoPostJson(endpointClinico, pedido, FHIR_JSON),
                HttpResponse.BodyHandlers.ofString());
        try {
            assertThat(chegouAoLaboratorio.await(30, TimeUnit.SECONDS)).isTrue();
            assertThat(ativarConfiguracao(versaoB)).isEqualTo(2);
            HttpResponse<String> ativa = get("/api/config/ativa");
            assertThat(ativa.statusCode()).isEqualTo(200);
            assertThat(json.readTree(ativa.body()).path("versao").asInt()).isEqualTo(2);
            assertThat(primeira.isDone()).isFalse();
        } finally {
            liberarResultado.countDown();
        }

        verificarVersaoDasObservacoes(primeira.get(30, TimeUnit.SECONDS), "Versão A");
        verificarVersaoDasObservacoes(postJson(endpointClinico, pedido, FHIR_JSON), "Versão B");

        var pedidos = ArgumentCaptor.forClass(JsonNode.class);
        verify(labClient, times(2)).enviarPedidoLegado(pedidos.capture(), anyBoolean(), anyLong());
        assertThat(pedidos.getAllValues()).extracting(p -> p.path("codigoExame").asText())
                .containsExactly("LAB-042", "LAB-142");
    }

    @Test
    void deveAlterarLaudoAoAtivarRegraEPreservarReferenciasFhir() throws Exception {
        simularLaudoSintetico();
        ObjectNode pedido = (ObjectNode) json.readTree(lerFixture("fixtures/solicitacao-bundle-entrada.json"));
        ((ObjectNode) pedido.at("/entry/0/resource/code/coding/0"))
                .put("system", "http://loinc.org")
                .put("code", "2345-7");

        assertThat(ativarConfiguracao(ConfiguracaoSinteticaTeste.conteudo())).isEqualTo(1);
        HttpResponse<String> primeira = postJson("/api/v1/clinical/requests", pedido.toString(), FHIR_JSON);
        verificarLaudoCorrelacionado(primeira, pedido, "Conclusão do laboratório sintético.");

        String novaConfig = configuracaoMvpComRegraConstanteDeLaudo("conclusion", "Conclusão da nova regra.");
        assertThat(ativarConfiguracao(novaConfig)).isEqualTo(2);
        HttpResponse<String> segunda = postJson("/api/v1/clinical/requests", pedido.toString(), FHIR_JSON);
        verificarLaudoCorrelacionado(segunda, pedido, "Conclusão da nova regra.");
    }

    @ParameterizedTest
    @CsvSource({
            "status,status-invalido,status",
            "resourceType,Observation,DiagnosticReport"
    })
    void deveRejeitarLaudoInvalidadoPelaRegraAtivaERecuperar(
            String destino, String valor, String diagnostico) throws Exception {
        simularLaudoSintetico();
        String pedido = json.readTree(ConfiguracaoSinteticaTeste.exemplos())
                .at("/ServiceRequest/fhir").toString();
        String invalida = configuracaoMvpComRegraConstanteDeLaudo(destino, valor);
        assertThat(ativarConfiguracao(invalida)).isEqualTo(1);

        HttpResponse<String> rejeicao = postJson("/api/v1/clinical/requests", pedido, FHIR_JSON);
        assertThat(rejeicao.statusCode()).as("Corpo recebido: %s", rejeicao.body()).isEqualTo(500);
        JsonNode erro = json.readTree(rejeicao.body());
        assertThat(erro.path("resourceType").asText()).isEqualTo("OperationOutcome");
        assertThat(erro.at("/issue/0/code").asText()).isEqualTo("exception");
        assertThat(erro.at("/issue/0/diagnostics").asText()).contains(diagnostico);
        assertThat(erro.has("entry")).isFalse();
        assertThat(validador.validar(rejeicao.body(), "OperationOutcome").isSuccessful()).isTrue();

        assertThat(ativarConfiguracao(ConfiguracaoSinteticaTeste.conteudo())).isEqualTo(2);
        verificarBundleComCodigoObservacao(postJson("/api/v1/clinical/requests", pedido, FHIR_JSON), "2345-7");
    }

    @Test
    void deveRejeitarConfiguracaoAtivaSemMapeamentoDoLaudo() throws Exception {
        simularLaudoSintetico();
        JsonNode ativaSemLaudo = json.readTree(ConfiguracaoSinteticaTeste.conteudo());
        ArrayNode mapeamentos = (ArrayNode) ativaSemLaudo.path("mapeamentos");
        for (int i = 0; i < mapeamentos.size(); i++) {
            if ("DiagnosticReport".equals(mapeamentos.get(i).path("recurso").asText())) {
                mapeamentos.remove(i);
                break;
            }
        }
        assertThat(ativarConfiguracao(ativaSemLaudo.toString())).isEqualTo(1);
        String pedido = json.readTree(ConfiguracaoSinteticaTeste.exemplos())
                .at("/ServiceRequest/fhir").toString();
        HttpResponse<String> rejeicao = postJson("/api/v1/clinical/requests", pedido, FHIR_JSON);
        assertThat(rejeicao.statusCode()).as("Corpo recebido: %s", rejeicao.body()).isEqualTo(422);
        JsonNode erro = json.readTree(rejeicao.body());
        assertThat(erro.path("resourceType").asText()).isEqualTo("OperationOutcome");
        assertThat(erro.at("/issue/0/code").asText()).isEqualTo("processing");
        assertThat(erro.at("/issue/0/diagnostics").asText()).contains("MAPEAMENTO_INEXISTENTE", "DiagnosticReport");
    }

    @Test
    void devePreservarConfiguracaoAtivaEFluxoClinicoQuandoSalvamentoInvalidoFalhar() throws Exception {
        HttpResponse<String> salvamentoV1 = postJson(
                "/api/config", configuracaoSintetica("EXAME-CI-01", "EXAME-CI-V1"), JSON_MEDIA_TYPE);
        assertThat(salvamentoV1.statusCode()).isEqualTo(201);

        String configInvalida = lerFixture("fixtures/config-invalida-semantica.json");
        HttpResponse<String> rejeicaoSemantica = postJson("/api/config", configInvalida, JSON_MEDIA_TYPE);
        assertThat(rejeicaoSemantica.statusCode()).isEqualTo(422);
        JsonNode erroSemantica = json.readTree(rejeicaoSemantica.body());
        assertThat(erroSemantica.path("erro").asText()).isEqualTo("CONFIG_INVALIDA");
        assertThat(erroSemantica.path("detalhes").size()).isPositive();

        String configRegraAvancadaInvalida = """
                {
                  "mapeamentos": [
                    {
                      "recurso": "Observation",
                      "toLegado": [],
                      "toFHIR": [
                        {
                          "caminhoOrigem": "$.resultado",
                          "caminhoDestino": "valueString",
                          "tipoConversao": "EXPRESSAO",
                          "parametroConversao": "(",
                          "obrigatorio": true
                        },
                        {
                          "caminhoOrigem": "$.situacao",
                          "caminhoDestino": "status",
                          "tipoConversao": "TRANSFORMACAO",
                          "parametroConversao": "inexistente",
                          "obrigatorio": true
                        }
                      ]
                    }
                  ],
                  "dominios": []
                }
                """;
        HttpResponse<String> rejeicaoRegraAvancada = postJson("/api/config", configRegraAvancadaInvalida, JSON_MEDIA_TYPE);
        assertThat(rejeicaoRegraAvancada.statusCode()).isEqualTo(422);
        JsonNode erroRegraAvancada = json.readTree(rejeicaoRegraAvancada.body());
        assertThat(erroRegraAvancada.path("erro").asText()).isEqualTo("CONFIG_INVALIDA");
        assertThat(erroRegraAvancada.path("detalhes").size()).isEqualTo(2);

        HttpResponse<String> ativa = get("/api/config/ativa");
        assertThat(ativa.statusCode()).isEqualTo(200);
        assertThat(json.readTree(ativa.body()).path("versao").asInt()).isEqualTo(1);
        assertThat(json.readTree(get("/api/auditoria").body()).size()).isEqualTo(1);

        HttpResponse<String> sucessoPreservado = postJson(
                "/api/v1/clinical/requests", pedidoComExame("EXAME-CI-01"), FHIR_JSON);
        verificarBundleComCodigoObservacao(sucessoPreservado, "EXAME-CI-V1");

        HttpResponse<String> naoMapeado = postJson(
                "/api/v1/clinical/requests", pedidoComExame("EXAME-NAO-MAPEADO"), FHIR_JSON);
        assertThat(naoMapeado.statusCode()).isEqualTo(422);
        JsonNode outcome = json.readTree(naoMapeado.body());
        assertThat(outcome.path("resourceType").asText()).isEqualTo("OperationOutcome");
        assertThat(outcome.at("/issue/0/code").asText()).isEqualTo("not-supported");
        assertThat(outcome.at("/issue/0/diagnostics").asText()).contains("CODIGO_SEM_EQUIVALENCIA");
        var validacaoOutcome = validador.validar(naoMapeado.body(), "OperationOutcome");
        assertThat(validacaoOutcome.isSuccessful()).isTrue();
    }

    @Test
    void deveValidarConfiguracaoPadraoERejeitarTipoDesconhecidoEDisponibilizarSaude() throws Exception {
        String configPadrao = ConfiguracaoSinteticaTeste.conteudo();
        HttpResponse<String> valida = postJson("/api/config/validar", configPadrao, JSON_MEDIA_TYPE);
        assertThat(valida.statusCode()).isEqualTo(200);
        assertThat(json.readTree(valida.body()).path("valida").asBoolean()).isTrue();

        String tipoDesconhecido = lerFixture("fixtures/config-invalida-tipo-desconhecido.json");
        HttpResponse<String> invalida = postJson("/api/config/validar", tipoDesconhecido, JSON_MEDIA_TYPE);
        assertThat(invalida.statusCode()).isEqualTo(400);
        assertThat(json.readTree(invalida.body()).path("erro").asText()).isEqualTo("CONFIG_SINTAXE");

        HttpResponse<String> healthGateway = get("/api/v1/health");
        assertThat(healthGateway.statusCode()).isEqualTo(200);
        assertThat(json.readTree(healthGateway.body()).path("status").asText()).isEqualTo("UP");

        HttpResponse<String> healthActuator = get("/actuator/health");
        assertThat(healthActuator.statusCode()).isEqualTo(200);
        assertThat(json.readTree(healthActuator.body()).path("status").asText()).isEqualTo("UP");
    }

    @Test
    void deveProcessarFluxoDocumentadoComMapeamentoMvpEExameLoinc() throws Exception {
        assertThat(ativarConfiguracao(ConfiguracaoSinteticaTeste.conteudo())).isEqualTo(1);
        String pedido = json.readTree(ConfiguracaoSinteticaTeste.exemplos()).required("ServiceRequest")
                .required("fhir").toString();

        HttpResponse<String> resposta = postJson("/api/v1/clinical/requests", pedido, FHIR_JSON);

        verificarBundleComCodigoObservacao(resposta, "2345-7");
        JsonNode bundle = json.readTree(resposta.body());
        assertThat(bundle.at("/entry/1/resource/code/coding/0/system").asText()).isEqualTo("http://loinc.org");
    }

    @Test
    void deveProcessarFluxoClinicoComMapeamentoDemoAtivoContraMockDoLaboratorio() throws Exception {
        String configDemo = lerFixture("fixtures/mapeamento-demo-sintetico.json");
        HttpResponse<String> salvamento = postJson("/api/config", configDemo, JSON_MEDIA_TYPE);
        assertThat(salvamento.statusCode()).isEqualTo(201);

        String pedido = lerFixture("fixtures/solicitacao-bundle-entrada.json");
        HttpResponse<String> resposta = postJson("/api/v1/clinical/requests", pedido, FHIR_JSON);

        assertThat(resposta.statusCode()).as("Corpo recebido: %s", resposta.body()).isEqualTo(200);
        var validacao = validador.validar(resposta.body(), "Bundle");
        assertThat(validacao.isSuccessful())
                .withFailMessage("Validação FHIR R4: %s", validacao.getMessages())
                .isTrue();

        JsonNode bundle = json.readTree(resposta.body());
        assertThat(bundle.path("resourceType").asText()).isEqualTo("Bundle");
        assertThat(bundle.path("type").asText()).isEqualTo("collection");
        assertThat(bundle.at("/entry/0/resource/resourceType").asText()).isEqualTo("DiagnosticReport");
        assertThat(bundle.at("/entry/1/resource/resourceType").asText()).isEqualTo("Observation");
    }

    private int ativarConfiguracao(String configuracao) throws IOException, InterruptedException {
        HttpResponse<String> resposta = postJson("/api/config", configuracao, JSON_MEDIA_TYPE);
        assertThat(resposta.statusCode()).as("Corpo recebido: %s", resposta.body()).isEqualTo(201);
        JsonNode versao = json.readTree(resposta.body());
        assertThat(versao.path("ativa").asBoolean()).isTrue();
        return versao.path("versao").asInt();
    }

    private String configuracaoMvpComVersao(String codigoLab, String marcador) {
        JsonNode configuracao = json.readTree(ConfiguracaoSinteticaTeste.conteudo());
        for (JsonNode dominio : configuracao.path("dominios")) {
            if ("codigos_exames".equals(dominio.path("nome").asText())) {
                ObjectNode equivalencias = (ObjectNode) dominio.path("equivalencia");
                JsonNode code = equivalencias.remove("LAB-042");
                equivalencias.set(codigoLab, code);
            }
        }
        for (JsonNode mapeamento : configuracao.path("mapeamentos")) {
            if ("Observation".equals(mapeamento.path("recurso").asText())) {
                ((ArrayNode) mapeamento.path("toFHIR")).addObject()
                        .put("caminhoDestino", "method.text")
                        .put("tipoConversao", "CONSTANTE")
                        .put("parametroConversao", marcador)
                        .put("obrigatorio", true);
            }
        }
        return configuracao.toString();
    }

    private String configuracaoMvpComRegraConstanteDeLaudo(String destino, String valor) {
        JsonNode configuracao = json.readTree(ConfiguracaoSinteticaTeste.conteudo());
        for (JsonNode mapeamento : configuracao.path("mapeamentos")) {
            if (!"DiagnosticReport".equals(mapeamento.path("recurso").asText())) {
                continue;
            }
            for (JsonNode regra : mapeamento.path("toFHIR")) {
                if (destino.equals(regra.path("caminhoDestino").asText())) {
                    ObjectNode regraAtualizada = (ObjectNode) regra;
                    regraAtualizada.remove("caminhoOrigem");
                    regraAtualizada.put("tipoConversao", "CONSTANTE").put("parametroConversao", valor);
                    return configuracao.toString();
                }
            }
        }
        throw new IllegalArgumentException("Regra de laudo ausente na fixture: " + destino);
    }

    private void simularLaudoSintetico() {
        doAnswer(chamada -> resultadoSintetico(chamada.getArgument(0)))
                .when(labClient).enviarPedidoLegado(any(), anyBoolean(), anyLong());
    }

    private ObjectNode resultadoSintetico(JsonNode pedidoLegado) {
        ObjectNode resposta = json.createObjectNode()
                .put("status_execucao", "CONCLUIDO")
                .put("numero_protocolo_lab", "LAB-PROT-001")
                .put("conclusao", "Conclusão do laboratório sintético.");
        ArrayNode itens = resposta.putArray("laudo_itens");
        String codigoLab = pedidoLegado.path("codigoExame").asText();
        for (double resultado : new double[]{92.4, 93.1}) {
            itens.addObject()
                    .put("codigoExame", codigoLab)
                    .put("situacao", "LIBERADO")
                    .put("resultado", resultado)
                    .put("unidade", "mg/dL");
        }
        return resposta;
    }

    private void verificarVersaoDasObservacoes(HttpResponse<String> resposta, String marcador) {
        verificarBundleComCodigoObservacao(resposta, "2345-7");
        JsonNode bundle = json.readTree(resposta.body());
        assertThat(bundle.path("entry").size()).isEqualTo(3);
        assertThat(bundle.at("/entry/1/resource/method/text").asText()).isEqualTo(marcador);
        assertThat(bundle.at("/entry/2/resource/method/text").asText()).isEqualTo(marcador);
    }

    private void verificarLaudoCorrelacionado(HttpResponse<String> resposta, JsonNode entrada, String conclusao) {
        verificarBundleComCodigoObservacao(resposta, "2345-7");
        JsonNode bundle = json.readTree(resposta.body());
        JsonNode laudo = bundle.at("/entry/0/resource");
        assertThat(laudo.at("/identifier/0/value").asText()).isEqualTo("LAB-PROT-001");
        assertThat(laudo.path("status").asText()).isEqualTo("final");
        assertThat(laudo.at("/code/coding/0/code").asText()).isEqualTo("11502-2");
        assertThat(laudo.path("conclusion").asText()).isEqualTo(conclusao);
        assertThat(laudo.at("/basedOn/0/reference").asText()).isEqualTo(entrada.at("/entry/0/fullUrl").asText());
        assertThat(laudo.at("/subject/reference").asText()).isEqualTo(entrada.at("/entry/1/fullUrl").asText());
        assertThat(laudo.at("/basedOn/0/reference").asText()).isEqualTo(bundle.at("/entry/4/fullUrl").asText());
        assertThat(laudo.at("/subject/reference").asText()).isEqualTo(bundle.at("/entry/3/fullUrl").asText());
        assertThat(laudo.path("result").size()).isEqualTo(2);
        assertThat(laudo.at("/result/0/reference").asText()).isEqualTo(bundle.at("/entry/1/fullUrl").asText());
        assertThat(laudo.at("/result/1/reference").asText()).isEqualTo(bundle.at("/entry/2/fullUrl").asText());
    }

    private void verificarBundleComCodigoObservacao(HttpResponse<String> resposta, String codigoEsperado) {
        assertThat(resposta.statusCode()).as("Corpo recebido: %s", resposta.body()).isEqualTo(200);
        assertThat(resposta.headers().firstValue("Content-Type"))
                .hasValueSatisfying(tipo -> assertThat(tipo).startsWith(FHIR_JSON));

        var validacao = validador.validar(resposta.body(), "Bundle");
        assertThat(validacao.isSuccessful())
                .withFailMessage("Validação FHIR R4: %s", validacao.getMessages())
                .isTrue();

        JsonNode bundle = json.readTree(resposta.body());
        assertThat(bundle.path("resourceType").asText()).isEqualTo("Bundle");
        assertThat(bundle.path("type").asText()).isEqualTo("collection");
        assertThat(bundle.at("/entry/0/resource/resourceType").asText()).isEqualTo("DiagnosticReport");
        assertThat(bundle.at("/entry/1/resource/resourceType").asText()).isEqualTo("Observation");
        assertThat(bundle.at("/entry/1/resource/code/coding/0/code").asText()).isEqualTo(codigoEsperado);
    }

    private String pedidoComExame(String codigoExame) throws IOException {
        ObjectNode pedido = (ObjectNode) json.readTree(lerFixture("fixtures/solicitacao-servicerequest-isolado.json"));
        ((ObjectNode) pedido.at("/code/coding/0")).put("code", codigoExame);
        return pedido.toString();
    }

    private String configuracaoSintetica(String codigoClinicaEntrada, String codigoClinicaSaida) {
        JsonNode configuracao = json.readTree(ConfiguracaoSinteticaTeste.conteudoLegado());
        for (JsonNode dominio : configuracao.path("dominios")) {
            switch (dominio.path("nome").asText()) {
                case "exames_clinica_para_lab" ->
                        ((ObjectNode) dominio).putObject("equivalencia").put(codigoClinicaEntrada, "LAB-042");
                case "exames_lab_para_clinica" ->
                        ((ObjectNode) dominio).putObject("equivalencia").put("LAB-042", codigoClinicaSaida);
            }
        }
        return configuracao.toString();
    }

    private HttpResponse<String> get(String caminho) throws IOException, InterruptedException {
        HttpRequest req = requisicao(caminho)
                .timeout(Duration.ofSeconds(30))
                .GET()
                .build();
        return cliente.send(req, HttpResponse.BodyHandlers.ofString());
    }

    private HttpResponse<String> postJson(String caminho, String corpo, String contentType)
            throws IOException, InterruptedException {
        return cliente.send(
                requisicaoPostJson(caminho, corpo, contentType),
                HttpResponse.BodyHandlers.ofString());
    }

    private HttpRequest requisicaoPostJson(String caminho, String corpo, String contentType) {
        HttpRequest.Builder builder = requisicao(caminho);
        if (caminho.startsWith("/api/config")) {
            builder.header("X-XSRF-TOKEN", csrf);
        }

        return builder
                .timeout(Duration.ofSeconds(60))
                .header("Content-Type", contentType)
                .header("Accept", contentType)
                .POST(HttpRequest.BodyPublishers.ofString(corpo))
                .build();
    }

    private HttpRequest.Builder requisicao(String caminho) {
        HttpRequest.Builder requisicao = HttpRequest.newBuilder(URI.create(urlLocal() + caminho));
        if (caminho.startsWith("/api/config") || caminho.equals("/api/auditoria") || caminho.equals("/api/auth/me")) {
            requisicao.header("Authorization", AUTORIZACAO);
        }
        return requisicao;
    }

    private String lerFixture(String classpath) throws IOException {
        return new ClassPathResource(classpath).getContentAsString(StandardCharsets.UTF_8);
    }

    private String urlLocal() {
        return "http://127.0.0.1:" + porta;
    }
}
