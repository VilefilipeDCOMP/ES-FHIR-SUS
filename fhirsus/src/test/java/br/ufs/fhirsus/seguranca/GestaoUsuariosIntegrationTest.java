package br.ufs.fhirsus.seguranca;

import br.ufs.fhirsus.config.entity.PapelUsuario;
import br.ufs.fhirsus.config.entity.UsuarioEntity;
import br.ufs.fhirsus.config.repository.UsuarioRepository;
import jakarta.servlet.http.Cookie;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;
import tools.jackson.databind.json.JsonMapper;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.httpBasic;
import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(properties = "spring.application.name=fhirsus-sec02-teste")
class GestaoUsuariosIntegrationTest {

    private static final String ROTA = "/api/usuarios";
    private static final String ADMIN = "admin-sec02";
    private static final String OUTRO_ADMIN = "outro-admin-sec02";
    private static final String EDITOR = "editor-sec02";
    private static final String NOVO = "novo-sec02";
    private static final String SENHA = "senha-sintetica-sec02";

    @Autowired WebApplicationContext contexto;
    @Autowired UsuarioRepository usuarios;
    @Autowired PasswordEncoder encoder;

    private final JsonMapper json = JsonMapper.builder().build();
    private MockMvc mvc;
    private UsuarioEntity administrador;
    private UsuarioEntity editor;

    @BeforeEach
    void prepararContas() {
        mvc = MockMvcBuilders.webAppContextSetup(contexto).apply(springSecurity()).build();
        administrador = criarConta(ADMIN, PapelUsuario.ADMINISTRADOR);
        editor = criarConta(EDITOR, PapelUsuario.EDITOR);
    }

    @AfterEach
    void limparContas() {
        for (String login : List.of(ADMIN, EDITOR, OUTRO_ADMIN, NOVO)) {
            usuarios.findByLogin(login).ifPresent(usuarios::delete);
        }
    }

    @Test
    void exigeAdministradorParaListarCadastrarEDesativar() throws Exception {
        String corpo = cadastro(NOVO, SENHA, "EDITOR");
        mvc.perform(get(ROTA)).andExpect(status().isUnauthorized());
        mvc.perform(novoUsuario(corpo)).andExpect(status().isUnauthorized());
        mvc.perform(desativacao(editor.getId())).andExpect(status().isUnauthorized());

        mvc.perform(get(ROTA).with(httpBasic(EDITOR, SENHA))).andExpect(status().isForbidden());
        mvc.perform(novoUsuario(corpo).with(httpBasic(EDITOR, SENHA))).andExpect(status().isForbidden());
        mvc.perform(desativacao(administrador.getId()).with(httpBasic(EDITOR, SENHA)))
                .andExpect(status().isForbidden());

        assertThat(usuarios.findByLogin(NOVO)).isEmpty();
        assertThat(usuarios.findById(administrador.getId()).orElseThrow().isAtivo()).isTrue();
    }

    @ParameterizedTest
    @EnumSource(PapelUsuario.class)
    void cadastraContaComHashEListaSomenteOsDadosPublicos(PapelUsuario papel) throws Exception {
        var csrf = obterCsrf(ADMIN);
        var resposta = escrever(novoUsuario(cadastro(NOVO, SENHA, papel.name())), ADMIN, csrf)
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.login").value(NOVO))
                .andExpect(jsonPath("$.papel").value(papel.name()))
                .andExpect(jsonPath("$.ativo").value(true))
                .andReturn().getResponse();
        var conta = usuarios.findByLogin(NOVO).orElseThrow();
        assertThat(json.readTree(resposta.getContentAsString()).size()).isEqualTo(4);
        assertThat(resposta.getContentAsString()).doesNotContain(SENHA, conta.getSenhaHash());
        assertThat(conta.getSenhaHash()).isNotEqualTo(SENHA).isNotEqualTo(administrador.getSenhaHash());
        assertThat(encoder.matches(SENHA, conta.getSenhaHash())).isTrue();
        mvc.perform(get("/api/auth/me").with(httpBasic(NOVO, SENHA)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.papel").value(papel.name()));
        mvc.perform(get(ROTA).with(httpBasic(ADMIN, SENHA)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.login == '" + NOVO + "')].id").value(conta.getId().intValue()))
                .andExpect(jsonPath("$[?(@.senhaHash)]").isEmpty());
    }

    @Test
    void exigeCsrfEDesativarImpedeAProximaAutenticacao() throws Exception {
        var csrf = obterCsrf(ADMIN);
        mvc.perform(get("/api/auth/me").with(httpBasic(EDITOR, SENHA))).andExpect(status().isOk());
        mvc.perform(novoUsuario(cadastro(NOVO, SENHA, "EDITOR")).with(httpBasic(ADMIN, SENHA)))
                .andExpect(status().isForbidden());
        mvc.perform(desativacao(editor.getId()).with(httpBasic(ADMIN, SENHA)))
                .andExpect(status().isForbidden());
        assertThat(usuarios.findById(editor.getId()).orElseThrow().isAtivo()).isTrue();

        for (int repeticao = 0; repeticao < 2; repeticao++) {
            escrever(desativacao(editor.getId()), ADMIN, csrf)
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.ativo").value(false));
        }
        mvc.perform(get("/api/auth/me").with(httpBasic(EDITOR, SENHA)))
                .andExpect(status().isUnauthorized());
        mvc.perform(get("/api/config/versoes").with(httpBasic(EDITOR, SENHA)))
                .andExpect(status().isUnauthorized());
        assertThat(usuarios.findById(editor.getId()).orElseThrow().isAtivo()).isFalse();
    }

    @Test
    void rejeitaCadastroInvalidoELoginDuplicadoSemEcoarSenha() throws Exception {
        var csrf = obterCsrf(ADMIN);
        escrever(novoUsuario(cadastro(EDITOR, SENHA, "EDITOR")), ADMIN, csrf)
                .andExpect(status().isConflict()).andExpect(jsonPath("$.issue[0].code").value("duplicate"));
        for (String corpo : List.of(
                cadastro("login:invalido", SENHA, "EDITOR"),
                cadastro(NOVO, "é".repeat(37), "EDITOR"),
                cadastro(NOVO, SENHA, "SEM_PAPEL"),
                cadastro(NOVO, SENHA, null))) {
            var resposta = escrever(novoUsuario(corpo), ADMIN, csrf)
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.resourceType").value("OperationOutcome"))
                    .andReturn().getResponse();
            assertThat(resposta.getContentAsString()).doesNotContain(SENHA, "é".repeat(37));
        }
        assertThat(usuarios.findByLogin(NOVO)).isEmpty();
    }

    @Test
    void rejeitaContentTypeDeCadastroNaoSuportadoComOperationOutcome() throws Exception {
        var csrf = obterCsrf(ADMIN);
        escrever(post(ROTA).contentType("text/plain").content("cadastro"), ADMIN, csrf)
                .andExpect(status().isUnsupportedMediaType())
                .andExpect(content().contentTypeCompatibleWith("application/fhir+json"))
                .andExpect(jsonPath("$.resourceType").value("OperationOutcome"))
                .andExpect(jsonPath("$.issue[0].code").value("not-supported"));
        assertThat(usuarios.findByLogin(NOVO)).isEmpty();
    }

    @Test
    void impedeDesativarAPropriaContaEInformaIdInexistente() throws Exception {
        var csrf = obterCsrf(ADMIN);
        escrever(desativacao(administrador.getId()), ADMIN, csrf).andExpect(status().isForbidden());
        escrever(desativacao(Long.MAX_VALUE), ADMIN, csrf).andExpect(status().isNotFound());
        assertThat(usuarios.findById(administrador.getId()).orElseThrow().isAtivo()).isTrue();
    }

    @Test
    void preservaUmAdministradorEmDesativacoesMutuasConcorrentes() throws Exception {
        var outro = criarConta(OUTRO_ADMIN, PapelUsuario.ADMINISTRADOR);
        var csrfAdmin = obterCsrf(ADMIN);
        var csrfOutro = obterCsrf(OUTRO_ADMIN);
        var iniciar = new CountDownLatch(1);
        var pool = Executors.newFixedThreadPool(2);
        try {
            var primeiro = pool.submit(() -> {
                iniciar.await();
                return escrever(desativacao(outro.getId()), ADMIN, csrfAdmin)
                        .andReturn().getResponse().getStatus();
            });
            var segundo = pool.submit(() -> {
                iniciar.await();
                return escrever(desativacao(administrador.getId()), OUTRO_ADMIN, csrfOutro)
                        .andReturn().getResponse().getStatus();
            });
            iniciar.countDown();
            List<Integer> respostas = List.of(primeiro.get(15, TimeUnit.SECONDS), segundo.get(15, TimeUnit.SECONDS));
            assertThat(respostas).contains(200).anyMatch(codigo -> codigo == 401 || codigo == 403);
            assertThat(usuarios.findAllById(List.of(administrador.getId(), outro.getId())))
                    .filteredOn(UsuarioEntity::isAtivo).hasSize(1);
        } finally {
            pool.shutdownNow();
        }
    }

    private UsuarioEntity criarConta(String login, PapelUsuario papel) {
        return usuarios.saveAndFlush(new UsuarioEntity(login, encoder.encode(SENHA), papel, true));
    }

    private Csrf obterCsrf(String login) throws Exception {
        var resposta = mvc.perform(get("/api/auth/me").with(httpBasic(login, SENHA)))
                .andExpect(status().isOk()).andReturn().getResponse();
        var cookie = resposta.getCookie("XSRF-TOKEN");
        String token = resposta.getHeader("X-XSRF-TOKEN");
        assertThat(cookie).isNotNull();
        assertThat(token).isNotBlank();
        return new Csrf(cookie, token);
    }

    private ResultActions escrever(MockHttpServletRequestBuilder requisicao, String login, Csrf csrf) throws Exception {
        return mvc.perform(requisicao.with(httpBasic(login, SENHA))
                .cookie(csrf.cookie()).header("X-XSRF-TOKEN", csrf.token()));
    }

    private static MockHttpServletRequestBuilder novoUsuario(String corpo) {
        return post(ROTA).contentType(MediaType.APPLICATION_JSON).content(corpo);
    }

    private static MockHttpServletRequestBuilder desativacao(long id) {
        return patch(ROTA + "/{id}/desativar", id);
    }

    private String cadastro(String login, String senha, String papel) {
        return json.createObjectNode().put("login", login).put("senha", senha).put("papel", papel).toString();
    }

    private record Csrf(Cookie cookie, String token) {}
}
