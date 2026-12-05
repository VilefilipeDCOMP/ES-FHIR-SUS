package br.ufs.fhirsus.config;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import br.ufs.fhirsus.ConfiguracaoSinteticaTeste;
import br.ufs.fhirsus.config.repository.AuditoriaMapeamentoRepository;
import br.ufs.fhirsus.config.repository.ConfigVersaoRepository;
import br.ufs.fhirsus.config.web.ApiExceptionHandler;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpInputMessage;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;
import org.springframework.web.context.request.ServletWebRequest;

@SpringBootTest
class ConfigControllerTest {

    @Autowired WebApplicationContext context;
    MockMvc mvc;
    @Autowired ConfigVersaoRepository configRepo;
    @Autowired AuditoriaMapeamentoRepository auditoriaRepo;

    @BeforeEach
    void limpar() {
        mvc = MockMvcBuilders.webAppContextSetup(context).build();
        auditoriaRepo.deleteAll();
        configRepo.deleteAll();
    }

    @Test
    void semConfigAtivaRetorna404() throws Exception {
        mvc.perform(get("/api/config/ativa"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.erro").value("SEM_CONFIG_ATIVA"));
    }

    @Test
    void versaoNaoNumericaNaReativacaoRetorna400() throws Exception {
        mvc.perform(post("/api/config/versoes/nao-inteiro/reativar"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void salvaJsonERetorna201() throws Exception {
        mvc.perform(post("/api/config").contentType("application/json").content(Fixtures.ler("config-valida.json")))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.versao").value(1))
                .andExpect(jsonPath("$.ativa").value(true));
    }

    @Test
    void aceitaMapeamentoMvpSinteticoNaValidacaoESalvamento() throws Exception {
        var mvp = ConfiguracaoSinteticaTeste.conteudo();

        mvc.perform(post("/api/config/validar").contentType("application/json").content(mvp))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.valida").value(true));

        mvc.perform(post("/api/config").contentType("application/json").content(mvp))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.versao").value(1))
                .andExpect(jsonPath("$.ativa").value(true));
    }

    @ParameterizedTest
    @ValueSource(strings = {"/api/config/validar", "/api/config", "/api/config/testar"})
    void retorna422ComOLocalDoCaminhoFhirInexistente(String rota) throws Exception {
        var config = """
            {"mapeamentos":[{"recurso":"Observation","toFHIR":[
              {"caminhoOrigem":"$.resultado","caminhoDestino":"valueQuantity.valorInexistente",
               "tipoConversao":"DIRETA","obrigatorio":true}]}]}
            """;
        String corpo = rota.endsWith("/testar")
                ? """
                    {"config":%s,"recurso":"Observation","sentido":"LEGADO_PARA_FHIR","exemploJson":{"resultado":42}}
                    """.formatted(config)
                : config;

        mvc.perform(post(rota).contentType("application/json").content(corpo))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.erro").value("CONFIG_INVALIDA"))
                .andExpect(jsonPath("$.detalhes.length()").value(1))
                .andExpect(jsonPath("$.detalhes[0].caminho").value("mapeamentos[0].toFHIR[0].caminhoDestino"));
        assertEquals(0, configRepo.count());
    }

    @Test
    void rejeitaTransformacaoEExpressaoInvalidasCom422PreservandoConfigAtiva() throws Exception {
        mvc.perform(post("/api/config").contentType("application/json").content(ConfiguracaoSinteticaTeste.conteudo()))
                .andExpect(status().isCreated());

        var jsonInvalido = """
            {"mapeamentos":[{"recurso":"Observation","toFHIR":[
              {"caminhoOrigem":"$.a","caminhoDestino":"code.coding[0].code","tipoConversao":"TRANSFORMACAO","parametroConversao":"inexistente","obrigatorio":true},
              {"caminhoOrigem":"$.b","caminhoDestino":"valueQuantity.value","tipoConversao":"EXPRESSAO","parametroConversao":"(","obrigatorio":true,"condicaoObrigatoriedade":"("}]}]}
            """;

        mvc.perform(post("/api/config/validar").contentType("application/json").content(jsonInvalido))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.erro").value("CONFIG_INVALIDA"))
                .andExpect(jsonPath("$.detalhes.length()").value(3));

        mvc.perform(post("/api/config").contentType("application/json").content(jsonInvalido))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.erro").value("CONFIG_INVALIDA"))
                .andExpect(jsonPath("$.detalhes[0].caminho").value("mapeamentos[0].toFHIR[0].parametroConversao"))
                .andExpect(jsonPath("$.detalhes[1].caminho").value("mapeamentos[0].toFHIR[1].parametroConversao"))
                .andExpect(jsonPath("$.detalhes[2].caminho").value("mapeamentos[0].toFHIR[1].condicaoObrigatoriedade"));

        mvc.perform(get("/api/config/ativa"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.versao").value(1));
    }

    @ParameterizedTest
    @ValueSource(strings = {
        "formatar_data(uuuu-dd, dd/MM/uuuu)",
        "formatar_data(YYYY-MM-dd, uuuu-MM-dd)",
        "formatar_data(uuuu-MM-EEE, uuuu-MM-dd)",
        "formatar_data([uuuu]-MM-dd, dd/MM/uuuu)",
        "formatar_data(uuuu-MM-dd B, uuuu-MM-dd HH:mm)"
    })
    void rejeitaPadroesTemporaisIncompletosCom422ConfigInvalida(String parametro) throws Exception {
        var json = """
            {"mapeamentos":[{"recurso":"Patient","toFHIR":[
              {"caminhoOrigem":"$.campo","caminhoDestino":"birthDate","tipoConversao":"TRANSFORMACAO","parametroConversao":"%s","obrigatorio":true}]}]}
            """.formatted(parametro);

        mvc.perform(post("/api/config/validar").contentType("application/json").content(json))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.erro").value("CONFIG_INVALIDA"))
                .andExpect(jsonPath("$.detalhes[0].caminho").value("mapeamentos[0].toFHIR[0].parametroConversao"));
    }

    @ParameterizedTest
    @ValueSource(strings = {
        "formatar_data(uuuu-MM-dd, dd/MM/uuuu)",
        "formatar_data(dd/MM/yyyy G, uuuu-MM-dd)",
        "formatar_data(uuuuMMdd[ HHmmss], dd/MM/uuuu[ HH:mm:ssXXX], UTC)",
        "formatar_data(uuuu-MM-dd hh:mm B, uuuu-MM-dd HH:mm)"
    })
    void aceitaPadroesTemporaisValidosCom200NaValidacaoHttp(String parametro) throws Exception {
        var json = """
            {"mapeamentos":[{"recurso":"Patient","toFHIR":[
              {"caminhoOrigem":"$.campo","caminhoDestino":"birthDate","tipoConversao":"TRANSFORMACAO","parametroConversao":"%s","obrigatorio":true}]}]}
            """.formatted(parametro);

        mvc.perform(post("/api/config/validar").contentType("application/json").content(json))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.valida").value(true));
    }

    @ParameterizedTest
    @ValueSource(strings = {"/api/config", "/api/config/validar", "/api/config/testar"})
    void corpoAusenteRetorna400(String rota) throws Exception {
        mvc.perform(post(rota).contentType("application/json"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.erro").value("CONFIG_SINTAXE"))
                .andExpect(jsonPath("$.mensagem").isNotEmpty());

        mvc.perform(post(rota).contentType("application/json").content(new byte[0]))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.erro").value("CONFIG_SINTAXE"))
                .andExpect(jsonPath("$.mensagem").isNotEmpty());
    }

    @Test
    void httpMessageNotReadableRetorna400ComConfigSintaxe() {
        var handler = new ApiExceptionHandler() {
            ResponseEntity<Object> chamar(HttpMessageNotReadableException ex) {
                return handleHttpMessageNotReadable(
                        ex, HttpHeaders.EMPTY, HttpStatus.BAD_REQUEST,
                        new ServletWebRequest(new MockHttpServletRequest()));
            }
        };
        var ex = new HttpMessageNotReadableException("Corpo ausente", (HttpInputMessage) null);
        var resposta = handler.chamar(ex);

        assertEquals(HttpStatus.BAD_REQUEST, resposta.getStatusCode());
        @SuppressWarnings("unchecked")
        var body = (Map<String, Object>) resposta.getBody();
        assertNotNull(body);
        assertEquals("CONFIG_SINTAXE", body.get("erro"));
        assertNotNull(body.get("mensagem"));
    }

    @ParameterizedTest
    @ValueSource(strings = {"/api/config", "/api/config/validar"})
    void rejeitaDominioComEquivalenciaNulaOuEmBrancoCom422(String rota) throws Exception {
        var jsonInvalido = """
            {
              "dominios": [
                { "nome": "sexo", "equivalencia": { "M": null, "F": "   ", "": "other" } }
              ],
              "mapeamentos": [
                { "recurso": "Patient", "toFHIR": [
                  { "caminhoOrigem": "$.sexo", "caminhoDestino": "gender", "tipoConversao": "DOMINIO", "parametroConversao": "sexo", "obrigatorio": true }
                ] }
              ]
            }
            """;

        mvc.perform(post(rota).contentType("application/json").content(jsonInvalido))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.erro").value("CONFIG_INVALIDA"))
                .andExpect(jsonPath("$.detalhes.length()").value(3))
                .andExpect(jsonPath("$.detalhes[0].caminho").value("dominios[0].equivalencia.M"))
                .andExpect(jsonPath("$.detalhes[1].caminho").value("dominios[0].equivalencia.F"))
                .andExpect(jsonPath("$.detalhes[2].caminho").value("dominios[0].equivalencia"));
    }

    @Test
    void sintaxeInvalidaRetorna400() throws Exception {
        mvc.perform(post("/api/config").contentType("application/json").content(Fixtures.ler("config-invalida-sintaxe.json")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.erro").value("CONFIG_SINTAXE"));
    }

    @Test
    void semanticaInvalidaRetorna422ComDetalhes() throws Exception {
        mvc.perform(post("/api/config").contentType("application/json").content(Fixtures.ler("config-invalida-semantica.json")))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.erro").value("CONFIG_INVALIDA"))
                .andExpect(jsonPath("$.detalhes.length()").value(6));
    }

    @Test
    void auditoriaListaOsRegistros() throws Exception {
        mvc.perform(post("/api/config").contentType("application/json").content(Fixtures.ler("config-valida.json")))
                .andExpect(status().isCreated());
        mvc.perform(get("/api/auditoria"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].responsavel").value("sistema-demo"))
                .andExpect(jsonPath("$[0].versaoAtual").value(1))
                .andExpect(jsonPath("$[0].versaoAnterior").isEmpty());
    }
}
