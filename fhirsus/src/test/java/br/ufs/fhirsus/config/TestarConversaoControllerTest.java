package br.ufs.fhirsus.config;

import static br.ufs.fhirsus.map.SentidoConversao.TO_FHIR;
import static br.ufs.fhirsus.map.SentidoConversao.TO_LEGADO;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.mockito.Mockito.clearInvocations;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import br.ufs.fhirsus.client.LabLegacyClient;
import br.ufs.fhirsus.config.domain.ConfigParser;
import br.ufs.fhirsus.config.domain.ConfigValidator;
import br.ufs.fhirsus.ConfiguracaoSinteticaTeste;
import br.ufs.fhirsus.config.repository.AuditoriaMapeamentoRepository;
import br.ufs.fhirsus.config.repository.ConfigVersaoRepository;
import br.ufs.fhirsus.config.service.AuditoriaService;
import br.ufs.fhirsus.map.MapeamentoConfig;
import br.ufs.fhirsus.map.MotorConversao;
import br.ufs.fhirsus.map.SentidoConversao;
import java.nio.charset.StandardCharsets;
import java.util.stream.Stream;
import java.util.stream.StreamSupport;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Named;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

@SpringBootTest
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class TestarConversaoControllerTest {

    private static final JsonMapper JSON = JsonMapper.builder()
            .enable(DeserializationFeature.USE_BIG_DECIMAL_FOR_FLOATS)
            .build();

    @Autowired WebApplicationContext context;
    @MockitoSpyBean ConfigVersaoRepository configRepo;
    @MockitoSpyBean AuditoriaMapeamentoRepository auditoriaRepo;
    @MockitoSpyBean AuditoriaService auditoriaService;
    @MockitoSpyBean LabLegacyClient labLegacyClient;

    private final MotorConversao motor = new MotorConversao();
    private final ConfigParser configParser = new ConfigParser();

    private MockMvc mvc;
    private String configMvpJson;
    private JsonNode configMvpNode;
    private MapeamentoConfig configMvp;
    private JsonNode exemplosMvp;

    @BeforeAll
    void carregarFixturesMvp() {
        configMvpJson = ConfiguracaoSinteticaTeste.conteudo();
        configMvpNode = JSON.readTree(configMvpJson);
        configMvp = configParser.parse(configMvpJson);
        exemplosMvp = JSON.readTree(ConfiguracaoSinteticaTeste.exemplos());
    }

    @BeforeEach
    void preparar() {
        mvc = MockMvcBuilders.webAppContextSetup(context).build();
        auditoriaRepo.deleteAll();
        configRepo.deleteAll();
        clearInvocations(configRepo, auditoriaRepo, auditoriaService, labLegacyClient);
    }

    @Test
    void funcionaSemConfiguracaoAtivaComZeroGravacoesEZeroChamadasAoLaboratorio() throws Exception {
        mvc.perform(get("/api/config/ativa"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.erro").value("SEM_CONFIG_ATIVA"));
        clearInvocations(configRepo, auditoriaRepo, auditoriaService, labLegacyClient);

        JsonNode entrada = exemplosMvp.required("ServiceRequest").required("fhir");
        ObjectNode esperadoMotor = motor.converter(entrada, "ServiceRequest", TO_LEGADO, configMvp);

        String resposta = mvc.perform(post("/api/config/testar")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(montarRequisicao(configMvpNode, "ServiceRequest", "FHIR_PARA_LEGADO", entrada)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.valido").value(true))
                .andExpect(jsonPath("$.erros.length()").value(0))
                .andReturn()
                .getResponse()
                .getContentAsString(StandardCharsets.UTF_8);

        assertEquals(esperadoMotor, JSON.readTree(resposta).required("resultado"));
        verifyNoInteractions(configRepo, auditoriaRepo, auditoriaService, labLegacyClient);

        mvc.perform(get("/api/config/ativa"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.erro").value("SEM_CONFIG_ATIVA"));
        mvc.perform(get("/api/config/versoes"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));
        mvc.perform(get("/api/auditoria"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));
    }

    @ParameterizedTest(name = "{0} [{1}] — {2}")
    @MethodSource("casosMvpNosDoisSentidos")
    void executaRegrasAvancadasDoMvpNosDoisSentidosComMesmaSaidaDoMotor(
            String recurso,
            String sentidoHttp,
            JsonNode caso) throws Exception {
        SentidoConversao sentidoMotor = paraSentidoMotor(sentidoHttp);
        JsonNode entrada = sentidoMotor == TO_LEGADO ? caso.required("fhir") : caso.required("legado");
        ObjectNode esperadoDiretoNoMotor = motor.converter(entrada, recurso, sentidoMotor, configMvp);

        String resposta = mvc.perform(post("/api/config/testar")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(montarRequisicao(configMvpNode, recurso, sentidoHttp, entrada)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.valido").value(true))
                .andExpect(jsonPath("$.erros.length()").value(0))
                .andReturn()
                .getResponse()
                .getContentAsString(StandardCharsets.UTF_8);

        JsonNode resultadoHttp = JSON.readTree(resposta).required("resultado");
        assertEquals(esperadoDiretoNoMotor, resultadoHttp);
        verifyNoInteractions(configRepo, auditoriaRepo, auditoriaService, labLegacyClient);
    }

    @ParameterizedTest(name = "Obrigatoriedade condicional satisfeita sem valor em Observation [{0}]")
    @CsvSource({
        "FHIR_PARA_LEGADO, preliminary",
        "LEGADO_PARA_FHIR, PARCIAL"
    })
    void respeitaObrigatoriedadeCondicionalQuandoCondicaoEhFalsaECamposAusentes(
            String sentidoHttp,
            String statusOuSituacao) throws Exception {
        SentidoConversao sentidoMotor = paraSentidoMotor(sentidoHttp);
        ObjectNode entrada = sentidoMotor == TO_LEGADO
                ? observacaoFhirSemResultado(statusOuSituacao)
                : observacaoLegadaSemResultado(statusOuSituacao);
        ObjectNode esperadoDiretoNoMotor = motor.converter(entrada, "Observation", sentidoMotor, configMvp);

        String resposta = mvc.perform(post("/api/config/testar")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(montarRequisicao(configMvpNode, "Observation", sentidoHttp, entrada)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.valido").value(true))
                .andExpect(jsonPath("$.erros.length()").value(0))
                .andReturn()
                .getResponse()
                .getContentAsString(StandardCharsets.UTF_8);

        assertEquals(esperadoDiretoNoMotor, JSON.readTree(resposta).required("resultado"));
        verifyNoInteractions(configRepo, auditoriaRepo, auditoriaService, labLegacyClient);
    }

    @Test
    void aplicaRascunhoDiferenteDaConfiguracaoAtivaPreservandoAtivaHistoricoEAuditoria() throws Exception {
        mvc.perform(post("/api/config")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(configMvpJson))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.versao").value(1));

        String ativaAntes = mvc.perform(get("/api/config/ativa"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.versao").value(1))
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        String versoesAntes = mvc.perform(get("/api/config/versoes"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        String auditoriaAntes = mvc.perform(get("/api/auditoria"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);

        ObjectNode rascunhoNode = configMvpNode.asObject().deepCopy();
        for (JsonNode map : rascunhoNode.withArray("mapeamentos")) {
            if ("ServiceRequest".equals(map.path("recurso").asString())) {
                for (JsonNode regra : map.withArray("toLegado")) {
                    if ("origem".equals(regra.path("caminhoDestino").asString())) {
                        ((ObjectNode) regra).put("parametroConversao", "RASCUNHO_EDITOR_P4");
                    }
                }
            }
            if ("DiagnosticReport".equals(map.path("recurso").asString())) {
                for (JsonNode regra : map.withArray("toFHIR")) {
                    if ("conclusion".equals(regra.path("caminhoDestino").asString())) {
                        ((ObjectNode) regra)
                                .put("tipoConversao", "EXPRESSAO")
                                .put("parametroConversao", "$valor & ' [rascunho]'");
                    }
                }
            }
        }
        MapeamentoConfig rascunhoModelo = configParser.parse(rascunhoNode.toString());

        clearInvocations(configRepo, auditoriaRepo, auditoriaService, labLegacyClient);

        JsonNode entradaPedido = exemplosMvp.required("ServiceRequest").required("fhir");
        ObjectNode saidaAtivaPedido = motor.converter(entradaPedido, "ServiceRequest", TO_LEGADO, configMvp);
        ObjectNode saidaRascunhoPedido = motor.converter(entradaPedido, "ServiceRequest", TO_LEGADO, rascunhoModelo);
        assertNotEquals(saidaAtivaPedido, saidaRascunhoPedido);

        String respIda = mvc.perform(post("/api/config/testar")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(montarRequisicao(rascunhoNode, "ServiceRequest", "FHIR_PARA_LEGADO", entradaPedido)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.valido").value(true))
                .andExpect(jsonPath("$.resultado.origem").value("RASCUNHO_EDITOR_P4"))
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        assertEquals(saidaRascunhoPedido, JSON.readTree(respIda).required("resultado"));

        JsonNode entradaLaudo = exemplosMvp.required("DiagnosticReport").required("legado");
        ObjectNode saidaAtivaLaudo = motor.converter(entradaLaudo, "DiagnosticReport", TO_FHIR, configMvp);
        ObjectNode saidaRascunhoLaudo = motor.converter(entradaLaudo, "DiagnosticReport", TO_FHIR, rascunhoModelo);
        assertNotEquals(saidaAtivaLaudo, saidaRascunhoLaudo);

        String respVolta = mvc.perform(post("/api/config/testar")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(montarRequisicao(rascunhoNode, "DiagnosticReport", "LEGADO_PARA_FHIR", entradaLaudo)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.valido").value(true))
                .andExpect(jsonPath("$.resultado.conclusion").value("Laudo sintético de demonstração. [rascunho]"))
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        assertEquals(saidaRascunhoLaudo, JSON.readTree(respVolta).required("resultado"));

        verifyNoInteractions(configRepo, auditoriaRepo, auditoriaService, labLegacyClient);

        String ativaDepois = mvc.perform(get("/api/config/ativa"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.versao").value(1))
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        String versoesDepois = mvc.perform(get("/api/config/versoes"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        String auditoriaDepois = mvc.perform(get("/api/auditoria"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);

        assertEquals(JSON.readTree(ativaAntes), JSON.readTree(ativaDepois));
        assertEquals(JSON.readTree(versoesAntes), JSON.readTree(versoesDepois));
        assertEquals(JSON.readTree(auditoriaAntes), JSON.readTree(auditoriaDepois));
    }

    @Test
    void rejeitaRascunhoInvalidoOuRequisicaoMalformadaComErrosExplicitosSemAlterarAtiva() throws Exception {
        mvc.perform(post("/api/config")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(configMvpJson))
                .andExpect(status().isCreated());
        clearInvocations(configRepo, auditoriaRepo, auditoriaService, labLegacyClient);

        JsonNode rascunhoInvalido = JSON.readTree("""
                {"mapeamentos":[{"recurso":"Observation","toFHIR":[
                  {"caminhoOrigem":"$.codigoExame","caminhoDestino":"code.coding[0].code","tipoConversao":"TRANSFORMACAO","parametroConversao":"inexistente","obrigatorio":true},
                  {"caminhoOrigem":"$.resultado","caminhoDestino":"valueQuantity.value","tipoConversao":"EXPRESSAO","parametroConversao":"(","obrigatorio":true,"condicaoObrigatoriedade":"("}
                ]}]}
                """);
        JsonNode exemploObs = exemplosMvp.required("Observation").required("legado");

        mvc.perform(post("/api/config/testar")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(montarRequisicao(rascunhoInvalido, "Observation", "LEGADO_PARA_FHIR", exemploObs)))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.erro").value("CONFIG_INVALIDA"))
                .andExpect(jsonPath("$.detalhes.length()").value(3))
                .andExpect(jsonPath("$.detalhes[0].caminho").value("mapeamentos[0].toFHIR[0].parametroConversao"))
                .andExpect(jsonPath("$.detalhes[1].caminho").value("mapeamentos[0].toFHIR[1].parametroConversao"))
                .andExpect(jsonPath("$.detalhes[2].caminho").value("mapeamentos[0].toFHIR[1].condicaoObrigatoriedade"));

        JsonNode configCampoDesconhecido = JSON.readTree(Fixtures.ler("config-invalida-campo-desconhecido.json"));
        mvc.perform(post("/api/config/testar")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(montarRequisicao(configCampoDesconhecido, "Patient", "LEGADO_PARA_FHIR", exemploObs)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.erro").value("CONFIG_SINTAXE"));

        mvc.perform(post("/api/config/testar")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(montarRequisicao(configMvpNode, "Observation", "SENTIDO_DESCONHECIDO", exemploObs)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.erro").value("REQUISICAO_INVALIDA"))
                .andExpect(jsonPath("$.detalhes[0].caminho").value("sentido"));

        mvc.perform(post("/api/config/testar").contentType(MediaType.APPLICATION_JSON))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.erro").value("CONFIG_SINTAXE"))
                .andExpect(jsonPath("$.mensagem").value("Conteúdo vazio"));

        mvc.perform(post("/api/config/testar").contentType(MediaType.APPLICATION_JSON).content(new byte[0]))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.erro").value("CONFIG_SINTAXE"))
                .andExpect(jsonPath("$.mensagem").value("Conteúdo vazio"));

        ObjectNode exemploAcimaDoLimite = JSON.createObjectNode();
        exemploAcimaDoLimite.put("payload", "x".repeat(1_000_001));
        mvc.perform(post("/api/config/testar")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(montarRequisicao(configMvpNode, "Patient", "FHIR_PARA_LEGADO", exemploAcimaDoLimite)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.erro").value("CONFIG_SINTAXE"));

        verifyNoInteractions(configRepo, auditoriaRepo, auditoriaService, labLegacyClient);
        mvc.perform(get("/api/config/ativa"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.versao").value(1));
    }

    @Test
    void retornaFalhasExplicitasDeConversaoSemAlterarAtivaNemChamarLaboratorio() throws Exception {
        mvc.perform(post("/api/config")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(configMvpJson))
                .andExpect(status().isCreated());
        clearInvocations(configRepo, auditoriaRepo, auditoriaService, labLegacyClient);

        // 1. Obrigatoriedade condicional acionada (status = final sem valueQuantity) -> CAMPO_OBRIGATORIO
        mvc.perform(post("/api/config/testar")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(montarRequisicao(
                                configMvpNode,
                                "Observation",
                                "FHIR_PARA_LEGADO",
                                observacaoFhirSemResultado("final"))))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.erro").value("FALHA_CONVERSAO"))
                .andExpect(jsonPath("$.codigo").value("CAMPO_OBRIGATORIO"))
                .andExpect(jsonPath("$.caminho").value("resultado"))
                .andExpect(jsonPath("$.detalhes[0].caminho").value("resultado"))
                .andExpect(jsonPath("$.detalhes[0].codigo").value("CAMPO_OBRIGATORIO"));

        // 2. Obrigatoriedade condicional acionada no sentido inverso (situacao = LIBERADO sem resultado) -> CAMPO_OBRIGATORIO
        mvc.perform(post("/api/config/testar")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(montarRequisicao(
                                configMvpNode,
                                "Observation",
                                "LEGADO_PARA_FHIR",
                                observacaoLegadaSemResultado("LIBERADO"))))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.erro").value("FALHA_CONVERSAO"))
                .andExpect(jsonPath("$.codigo").value("CAMPO_OBRIGATORIO"))
                .andExpect(jsonPath("$.caminho").value("valueQuantity.value"));

        // 3. Código sem equivalência em domínio -> CODIGO_SEM_EQUIVALENCIA
        ObjectNode vinculoCodigoDesconhecido = exemplosMvp.required("PractitionerRole").required("fhir").asObject().deepCopy();
        vinculoCodigoDesconhecido.withArray("code").get(0).withArray("coding").get(0).asObject().put("code", "inexistente");

        mvc.perform(post("/api/config/testar")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(montarRequisicao(
                                configMvpNode,
                                "PractitionerRole",
                                "FHIR_PARA_LEGADO",
                                vinculoCodigoDesconhecido)))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.erro").value("FALHA_CONVERSAO"))
                .andExpect(jsonPath("$.codigo").value("CODIGO_SEM_EQUIVALENCIA"))
                .andExpect(jsonPath("$.caminho").value("$.code[0].coding[0].code"));

        // 4. Falha em $assert de expressão JSONata -> VALOR_INVALIDO
        ObjectNode pedidoDoisIds = exemplosMvp.required("ServiceRequest").required("fhir").asObject().deepCopy();
        pedidoDoisIds.withArray("identifier").addObject()
                .put("system", "https://clinica.example/identificadores/pedidos")
                .put("value", "PED-002");

        mvc.perform(post("/api/config/testar")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(montarRequisicao(
                                configMvpNode,
                                "ServiceRequest",
                                "FHIR_PARA_LEGADO",
                                pedidoDoisIds)))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.erro").value("FALHA_CONVERSAO"))
                .andExpect(jsonPath("$.codigo").value("VALOR_INVALIDO"))
                .andExpect(jsonPath("$.caminho").value("numeroPedido"));

        verifyNoInteractions(configRepo, auditoriaRepo, auditoriaService, labLegacyClient);
        mvc.perform(get("/api/config/ativa"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.versao").value(1));
        mvc.perform(get("/api/auditoria"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1));
    }

    private Stream<Arguments> casosMvpNosDoisSentidos() {
        return ConfigValidator.RECURSOS.stream().sorted()
                .flatMap(recurso -> {
                    var exemplo = exemplosMvp.required(recurso);
                    var variantes = StreamSupport.stream(exemplo.path("variantes").spliterator(), false)
                            .map(v -> Named.named(v.required("cenario").asString(), v));
                    return Stream.concat(Stream.of(Named.named("Cenário principal", exemplo)), variantes)
                            .flatMap(caso -> Stream.of("FHIR_PARA_LEGADO", "LEGADO_PARA_FHIR")
                                    .map(sentido -> Arguments.of(recurso, sentido, caso)));
                });
    }

    private static SentidoConversao paraSentidoMotor(String sentidoHttp) {
        return "FHIR_PARA_LEGADO".equals(sentidoHttp) ? TO_LEGADO : TO_FHIR;
    }

    private String montarRequisicao(JsonNode config, String recurso, String sentido, JsonNode exemploJson) {
        ObjectNode raiz = JSON.createObjectNode();
        raiz.set("config", config);
        raiz.put("recurso", recurso);
        raiz.put("sentido", sentido);
        raiz.set("exemploJson", exemploJson);
        return raiz.toString();
    }

    private ObjectNode observacaoFhirSemResultado(String status) {
        var obs = exemplosMvp.required("Observation").required("fhir").asObject().deepCopy();
        obs.put("status", status);
        obs.remove("valueQuantity");
        return obs;
    }

    private ObjectNode observacaoLegadaSemResultado(String situacao) {
        var obs = exemplosMvp.required("Observation").required("legado").asObject().deepCopy();
        obs.put("situacao", situacao);
        obs.remove("resultado");
        obs.remove("unidade");
        return obs;
    }
}
