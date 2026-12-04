package br.ufs.fhirsus.scenarios;

import br.ufs.fhirsus.config.entity.PapelUsuario;
import br.ufs.fhirsus.config.entity.UsuarioEntity;
import br.ufs.fhirsus.config.repository.AuditoriaMapeamentoRepository;
import br.ufs.fhirsus.config.repository.ConfigVersaoRepository;
import br.ufs.fhirsus.config.repository.UsuarioRepository;
import java.net.CookieManager;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Base64;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.core.io.ClassPathResource;
import org.springframework.security.crypto.password.PasswordEncoder;
import tools.jackson.databind.json.JsonMapper;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = "server.address=127.0.0.1")
class SegurancaIntegrationTest {

    private static final String SENHA = "senha-sintetica-db01";
    private static final String ADMIN = "admin-seguranca";
    private static final String EDITOR = "editor-seguranca";
    private static final String INATIVO = "inativo-seguranca";

    @LocalServerPort
    private int porta;

    @Autowired
    private UsuarioRepository usuarios;

    @Autowired
    private PasswordEncoder encoder;

    @Autowired
    private AuditoriaMapeamentoRepository auditoria;

    @Autowired
    private ConfigVersaoRepository configuracoes;

    private final HttpClient cliente = HttpClient.newBuilder().cookieHandler(new CookieManager()).build();
    private final JsonMapper json = JsonMapper.builder().build();
    private List<UsuarioEntity> contas = List.of();

    @BeforeEach
    void criarContas() {
        String hash = encoder.encode(SENHA);
        contas = usuarios.saveAll(List.of(
                new UsuarioEntity(ADMIN, hash, PapelUsuario.ADMINISTRADOR, true),
                new UsuarioEntity(EDITOR, hash, PapelUsuario.EDITOR, true),
                new UsuarioEntity(INATIVO, hash, PapelUsuario.EDITOR, false)));
    }

    @AfterEach
    void limparBanco() {
        auditoria.deleteAll();
        configuracoes.deleteAll();
        usuarios.deleteAll(contas);
    }

    @Test
    void deveSolicitarCredencialNasRotasProtegidas() throws Exception {
        for (String caminho : List.of("/api/config/ativa", "/api/auditoria", "/api/auth/me")) {
            verificarNaoAutenticado(enviar(requisicao(caminho)));
        }
        verificarNaoAutenticado(enviar(requisicao("/api/config").POST(HttpRequest.BodyPublishers.noBody())));
    }

    @Test
    void deveRecusarSenhaInvalidaEContaInativa() throws Exception {
        verificarNaoAutenticado(enviar(requisicao("/api/auth/me")
                .header("Authorization", basic(EDITOR, "senha-incorreta"))));
        verificarNaoAutenticado(enviar(autenticada("/api/auth/me", INATIVO)));
    }

    @Test
    void deveRetornar401SemDesafioBasicParaAjax() throws Exception {
        var semCredencial = enviar(requisicao("/api/auth/me")
                .header("X-Requested-With", "XMLHttpRequest"));
        var senhaInvalida = enviar(requisicao("/api/auth/me")
                .header("X-Requested-With", "XMLHttpRequest")
                .header("Authorization", basic(EDITOR, "senha-incorreta")));

        for (var resposta : List.of(semCredencial, senhaInvalida)) {
            verificarErro(resposta, 401, "login");
            assertThat(resposta.headers().firstValue("WWW-Authenticate")).isEmpty();
        }
    }

    @Test
    void deveRestringirConsultaDaAuditoriaAoAdministrador() throws Exception {
        verificarErro(enviar(autenticada("/api/auditoria", EDITOR)), 403, "forbidden");
        assertThat(enviar(autenticada("/api/auditoria", ADMIN)).statusCode()).isEqualTo(200);
    }

    @ParameterizedTest
    @CsvSource({ADMIN + ", ADMINISTRADOR", EDITOR + ", EDITOR"})
    void deveInformarIdentidadeEPapelSemCriarSessao(String login, String papel) throws Exception {
        var resposta = enviar(autenticada("/api/auth/me", login));
        assertThat(resposta.statusCode()).isEqualTo(200);
        assertThat(json.readTree(resposta.body())).isEqualTo(json.createObjectNode()
                .put("usuario", login)
                .put("papel", papel));
        assertThat(resposta.headers().allValues("Set-Cookie"))
                .noneMatch(cookie -> cookie.startsWith("JSESSIONID="));
        verificarNaoAutenticado(enviar(requisicao("/api/auth/me")));
    }

    @Test
    void deveManterRotasPublicasSemCredencial() throws Exception {
        for (String caminho : List.of("/api/v1/health", "/actuator/health", "/openapi.yaml")) {
            assertThat(enviar(requisicao(caminho)).statusCode()).as(caminho).isEqualTo(200);
        }
        assertThat(enviar(requisicao("/api/v1/health")
                .header("Authorization", basic("inexistente", SENHA))).statusCode()).isEqualTo(200);
    }

    @Test
    void deveExigirCsrfERegistrarOLoginDoEditorNaConfiguracaoENaAuditoria() throws Exception {
        String configuracao = new ClassPathResource("fixtures/config-valida.json")
                .getContentAsString(StandardCharsets.UTF_8);
        var identidade = enviar(autenticada("/api/auth/me", EDITOR));
        String csrf = identidade.headers().firstValue("X-XSRF-TOKEN").orElseThrow();

        verificarErro(enviar(salvarConfiguracao(configuracao)), 403, "forbidden");
        verificarErro(enviar(salvarConfiguracao(configuracao).header("X-XSRF-TOKEN", "invalido")), 403, "forbidden");
        assertThat(configuracoes.count()).isZero();

        var salvamento = enviar(salvarConfiguracao(configuracao).header("X-XSRF-TOKEN", csrf));
        assertThat(salvamento.statusCode()).isEqualTo(201);
        assertThat(json.readTree(salvamento.body()).path("criadoPor").asText()).isEqualTo(EDITOR);
        var consulta = enviar(autenticada("/api/auditoria", ADMIN));
        assertThat(consulta.statusCode()).isEqualTo(200);
        var registro = json.readTree(consulta.body()).path(0);
        assertThat(registro.path("responsavel").asText()).isEqualTo(EDITOR);
        assertThat(registro.path("datahora").asText()).endsWith("Z");
    }

    private HttpRequest.Builder salvarConfiguracao(String configuracao) {
        return autenticada("/api/config", EDITOR)
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(configuracao));
    }

    private void verificarNaoAutenticado(HttpResponse<String> resposta) {
        verificarErro(resposta, 401, "login");
        assertThat(resposta.headers().firstValue("WWW-Authenticate"))
                .hasValueSatisfying(valor -> assertThat(valor).startsWith("Basic realm="));
    }

    private void verificarErro(HttpResponse<String> resposta, int status, String codigo) {
        assertThat(resposta.statusCode()).as(resposta.body()).isEqualTo(status);
        assertThat(resposta.headers().firstValue("Content-Type")).contains("application/fhir+json");
        var erro = json.readTree(resposta.body());
        assertThat(erro.path("resourceType").asText()).isEqualTo("OperationOutcome");
        assertThat(erro.at("/issue/0/code").asText()).isEqualTo(codigo);
    }

    private HttpResponse<String> enviar(HttpRequest.Builder requisicao) throws Exception {
        return cliente.send(requisicao.build(), HttpResponse.BodyHandlers.ofString());
    }

    private HttpRequest.Builder autenticada(String caminho, String login) {
        return requisicao(caminho).header("Authorization", basic(login, SENHA));
    }

    private HttpRequest.Builder requisicao(String caminho) {
        return HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + porta + caminho))
                .timeout(Duration.ofSeconds(30));
    }

    private static String basic(String login, String senha) {
        return "Basic " + Base64.getEncoder().encodeToString((login + ":" + senha).getBytes(StandardCharsets.UTF_8));
    }
}
