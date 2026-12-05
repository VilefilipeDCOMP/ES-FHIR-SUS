package br.ufs.fhirsus.auditoria;

import br.ufs.fhirsus.ConfiguracaoSinteticaTeste;
import br.ufs.fhirsus.client.LabLegacyClient;
import br.ufs.fhirsus.config.entity.PapelUsuario;
import br.ufs.fhirsus.config.entity.UsuarioEntity;
import br.ufs.fhirsus.config.repository.AuditoriaMapeamentoRepository;
import br.ufs.fhirsus.config.repository.ConfigVersaoRepository;
import br.ufs.fhirsus.config.repository.UsuarioRepository;
import br.ufs.fhirsus.config.service.ConfigService;
import br.ufs.fhirsus.exception.LabTimeoutException;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.httpBasic;
import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@ExtendWith(OutputCaptureExtension.class)
class AuditoriaTransmissaoIntegrationTest {

    private static final String CONSULTA = "/api/auditoria/transmissoes";
    private static final String SENHA = "senha-sintetica-db02";
    private static final String MARCADOR_CLINICO = "marcador-clinico-sintetico";

    @Autowired WebApplicationContext contexto;
    @Autowired EventoTransmissaoRepository eventos;
    @Autowired ConfigService configuracao;
    @Autowired ConfigVersaoRepository versoes;
    @Autowired AuditoriaMapeamentoRepository auditoriaConfig;
    @Autowired UsuarioRepository usuarios;
    @Autowired PasswordEncoder encoder;
    @Autowired JdbcTemplate jdbc;
    @MockitoBean LabLegacyClient laboratorio;

    private final JsonMapper json = JsonMapper.builder().build();
    private MockMvc mvc;
    private int versao;

    @BeforeEach
    void preparar() {
        mvc = MockMvcBuilders.webAppContextSetup(contexto).apply(springSecurity()).build();
        versao = configuracao.salvar(ConfiguracaoSinteticaTeste.conteudo()).getVersao();
    }

    @AfterEach
    void limpar() {
        eventos.deleteAll();
        auditoriaConfig.deleteAll();
        versoes.deleteAll();
        usuarios.findByLogin("admin-db02").ifPresent(usuarios::delete);
        usuarios.findByLogin("editor-db02").ifPresent(usuarios::delete);
    }

    @Test
    void gravaAntesDoDespachoEPermiteConsultarSoComoAdministrador() throws Exception {
        usuarios.save(new UsuarioEntity("admin-db02", encoder.encode(SENHA), PapelUsuario.ADMINISTRADOR, true));
        usuarios.save(new UsuarioEntity("editor-db02", encoder.encode(SENHA), PapelUsuario.EDITOR, true));
        simularLaboratorio();

        String id = enviar(pedido()).andExpect(status().isOk())
                .andExpect(jsonPath("$.resourceType").value("Bundle"))
                .andReturn().getResponse().getHeader("X-Correlation-Id");
        var evento = eventos.findById(UUID.fromString(id)).orElseThrow();
        assertThat(eventos.count()).isEqualTo(1);
        assertThat(evento.getVersaoConfiguracao()).isEqualTo(versao);
        assertThat(evento.getStatusHttp()).isEqualTo(200);
        assertThat(evento.getCodigoFalha()).isNull();

        mvc.perform(get(CONSULTA)).andExpect(status().isUnauthorized());
        mvc.perform(get(CONSULTA).with(httpBasic("editor-db02", SENHA))).andExpect(status().isForbidden());
        var resposta = mvc.perform(get(CONSULTA).with(httpBasic("admin-db02", SENHA)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content[0].id").value(id))
                .andExpect(jsonPath("$.content[0].statusHttp").value(200))
                .andReturn().getResponse().getContentAsString();
        assertThat(resposta).doesNotContain(MARCADOR_CLINICO, "LAB-PROT-001", "92.4");
    }

    @Test
    void bloqueiaDespachoSeGravacaoInicialFalhar(CapturedOutput logs) throws Exception {
        jdbc.execute("alter table auditoria_transmissao add constraint teste_auditoria check (status_http is not null)");
        try {
            String id = enviar(pedido()).andExpect(status().isServiceUnavailable())
                    .andExpect(jsonPath("$.resourceType").value("OperationOutcome"))
                    .andExpect(jsonPath("$.issue[0].code").value("transient"))
                    .andReturn().getResponse().getHeader("X-Correlation-Id");
            verifyNoInteractions(laboratorio);
            assertThat(eventos.count()).isZero();
            assertThat(logs.getOut()).contains("momento=INICIO correlacao=" + id)
                    .doesNotContain(MARCADOR_CLINICO);
        } finally {
            jdbc.execute("alter table auditoria_transmissao drop constraint teste_auditoria");
        }
    }

    @Test
    void retorna500SemBundleSeGravacaoFinalFalhar(CapturedOutput logs) throws Exception {
        simularLaboratorio();
        bloquearDesfecho();
        try {
            String id = enviar(pedido()).andExpect(status().isInternalServerError())
                    .andExpect(jsonPath("$.resourceType").value("OperationOutcome"))
                    .andExpect(jsonPath("$.issue[0].code").value("exception"))
                    .andExpect(jsonPath("$.entry").doesNotExist())
                    .andReturn().getResponse().getHeader("X-Correlation-Id");
            assertThat(eventos.findById(UUID.fromString(id)).orElseThrow().getStatusHttp()).isNull();
            assertThat(logs.getOut()).contains("momento=DESFECHO correlacao=" + id)
                    .doesNotContain(MARCADOR_CLINICO);
        } finally {
            jdbc.execute("alter table auditoria_transmissao drop constraint teste_auditoria");
        }
    }

    @Test
    void preservaErroDeLaboratorioEEntradaSeGravacaoFinalFalhar() throws Exception {
        when(laboratorio.enviarPedidoLegado(any(), anyBoolean(), anyLong()))
                .thenThrow(new LabTimeoutException("Timeout sintético"));
        bloquearDesfecho();
        try {
            enviar("{").andExpect(status().isBadRequest()).andExpect(jsonPath("$.issue[0].code").value("structure"));
            String id = enviar(pedido()).andExpect(status().isGatewayTimeout())
                    .andExpect(jsonPath("$.issue[0].code").value("timeout"))
                    .andReturn().getResponse().getHeader("X-Correlation-Id");
            assertThat(eventos.count()).isEqualTo(1);
            assertThat(eventos.findById(UUID.fromString(id)).orElseThrow().getStatusHttp()).isNull();
        } finally {
            jdbc.execute("alter table auditoria_transmissao drop constraint teste_auditoria");
        }
    }

    @Test
    void registraRejeicaoDeEntradaSemVersaoETimeoutComVersao() throws Exception {
        when(laboratorio.enviarPedidoLegado(any(), anyBoolean(), anyLong()))
                .thenThrow(new LabTimeoutException(MARCADOR_CLINICO));
        enviar("{").andExpect(status().isBadRequest());
        enviar(pedido()).andExpect(status().isGatewayTimeout());
        assertThat(eventos.findAll()).anySatisfy(evento -> {
            assertThat(evento.getStatusHttp()).isEqualTo(400);
            assertThat(evento.getVersaoConfiguracao()).isNull();
            assertThat(evento.getCodigoFalha()).isEqualTo(EventoTransmissao.CodigoFalha.ENTRADA_INVALIDA);
        }).anySatisfy(evento -> {
            assertThat(evento.getStatusHttp()).isEqualTo(504);
            assertThat(evento.getVersaoConfiguracao()).isEqualTo(versao);
            assertThat(evento.getCodigoFalha()).isEqualTo(EventoTransmissao.CodigoFalha.TIMEOUT_LABORATORIO);
        });
    }

    private void bloquearDesfecho() {
        jdbc.execute("alter table auditoria_transmissao add constraint teste_auditoria check (status_http is null)");
    }

    private void simularLaboratorio() {
        when(laboratorio.enviarPedidoLegado(any(), anyBoolean(), anyLong())).thenAnswer(chamada -> {
            assertThat(eventos.findAll()).singleElement().satisfies(evento -> {
                assertThat(evento.getStatusHttp()).isNull();
                assertThat(evento.getVersaoConfiguracao()).isEqualTo(versao);
            });
            ObjectNode pedidoLegado = chamada.getArgument(0);
            var resposta = json.createObjectNode()
                    .put("status_execucao", "CONCLUIDO").put("numero_protocolo_lab", "LAB-PROT-001");
            resposta.putArray("laudo_itens").addObject()
                    .put("codigoExame", pedidoLegado.path("codigoExame").asText())
                    .put("situacao", "LIBERADO").put("resultado", 92.4).put("unidade", "mg/dL");
            return resposta;
        });
    }

    private ResultActions enviar(String corpo) throws Exception {
        return mvc.perform(post("/api/v1/clinical/requests")
                .contentType("application/fhir+json")
                .header("X-Correlation-Id", MARCADOR_CLINICO)
                .content(corpo));
    }

    private String pedido() throws Exception {
        var fixture = new ClassPathResource("fixtures/solicitacao-servicerequest-isolado.json");
        var pedido = (ObjectNode) json.readTree(fixture.getContentAsString(StandardCharsets.UTF_8));
        ((ObjectNode) pedido.at("/code/coding/0")).put("system", "http://loinc.org").put("code", "2345-7");
        ((ObjectNode) pedido.at("/identifier/0")).put("value", MARCADOR_CLINICO);
        return pedido.toString();
    }
}
