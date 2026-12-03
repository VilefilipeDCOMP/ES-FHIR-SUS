package br.ufs.fhirsus.config;

import static org.junit.jupiter.api.Assertions.*;

import br.ufs.fhirsus.config.domain.ConfigParser;
import br.ufs.fhirsus.config.domain.ConfigValidator;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

class ConfigValidatorTest {
    private final ConfigParser parser = new ConfigParser();
    private final ConfigValidator validator = new ConfigValidator();

    @Test
    void configValidaNaoTemErros() {
        assertTrue(validator.validar(parser.parse(Fixtures.ler("config-valida.json"))).isEmpty());
    }

    @Test
    void configInvalidaReportaTodosOsErros() {
        var erros = validator.validar(parser.parse(Fixtures.ler("config-invalida-semantica.json")));
        assertEquals(6, erros.size(), erros.toString());
        assertTrue(erros.stream().anyMatch(e -> e.caminho().equals("mapeamentos[0].recurso")));
        assertTrue(erros.stream().anyMatch(e -> e.mensagem().contains("domínio inexistente")));
        assertTrue(erros.stream().anyMatch(e -> e.mensagem().contains("duplicado")));
        assertTrue(erros.stream().anyMatch(e -> e.mensagem().contains("obrigatório em CONSTANTE")));
        assertTrue(erros.stream().anyMatch(e -> e.caminho().endsWith(".obrigatorio")));
        assertTrue(erros.stream().anyMatch(e -> e.mensagem().contains("ao menos 1 regra")));
    }

    @Test
    void parametroEmDiretaEInvalidoETipoEObrigatorio() {
        var json = """
            {"mapeamentos":[{"recurso":"Patient","toFHIR":[
              {"caminhoOrigem":"$.a","caminhoDestino":"gender","tipoConversao":"DIRETA","parametroConversao":"x","obrigatorio":true},
              {"caminhoOrigem":"$.b","caminhoDestino":"active","obrigatorio":true}]}]}
            """;
        var erros = validator.validar(parser.parse(json));
        assertTrue(erros.stream().anyMatch(e -> e.mensagem().contains("vazio em DIRETA")));
        assertTrue(erros.stream().anyMatch(e -> e.caminho().endsWith(".tipoConversao")));
    }

    @ParameterizedTest
    @ValueSource(strings = {"", "   "})
    void aceitaDiretaComParametroVazioOuEmBranco(String parametro) {
        var json = """
            {"mapeamentos":[{"recurso":"Patient","toFHIR":[
              {"caminhoOrigem":"$.a","caminhoDestino":"gender","tipoConversao":"DIRETA","parametroConversao":"%s","obrigatorio":true}]}]}
            """.formatted(parametro);
        var erros = validator.validar(parser.parse(json));
        assertTrue(erros.isEmpty(), erros.toString());
    }

    @Test
    void configNulaEInvalida() {
        assertFalse(validator.validar(null).isEmpty());
    }

    @Test
    void origemSemRaizEDestinoConflitanteSaoErros() {
        var json = """
            {"mapeamentos":[{"recurso":"Patient","toFHIR":[
              {"caminhoOrigem":"paciente.nome","caminhoDestino":"dados.codigo","tipoConversao":"DIRETA","parametroConversao":null,"obrigatorio":true},
              {"caminhoOrigem":"$.b","caminhoDestino":"dados[0]","tipoConversao":"DIRETA","parametroConversao":null,"obrigatorio":true}]}]}
            """;
        var erros = validator.validar(parser.parse(json));
        assertTrue(erros.stream().anyMatch(e -> e.caminho().endsWith("[0].caminhoOrigem")));
        assertTrue(erros.stream().anyMatch(e -> e.caminho().endsWith("[1].caminhoDestino")));
    }

    @Test
    void aceitaMapeamentoMvpSinteticoCompletoSemErros() throws IOException {
        assertTrue(validator.validar(parser.parse(Fixtures.ler("mapeamento-mvp-sintetico.json"))).isEmpty());
        try (var mainFixture = getClass().getResourceAsStream("/mapeamento-mvp-sintetico.json")) {
            assertNotNull(mainFixture, "Fixture principal /mapeamento-mvp-sintetico.json ausente");
            var jsonPrincipal = new String(mainFixture.readAllBytes(), StandardCharsets.UTF_8);
            assertTrue(validator.validar(parser.parse(jsonPrincipal)).isEmpty());
        }
    }

    @ParameterizedTest
    @ValueSource(strings = {
        "apenas_numeros",
        " apenas_numeros ",
        "para_decimal",
        " para_decimal ",
        "formatar_data(uuuu-MM-dd, dd/MM/uuuu)",
        "formatar_data(dd/MM/yyyy G, uuuu-MM-dd)",
        "formatar_data(FHIR_DATE_TIME, uuuuMMdd HHmmss, zonaDestino=America/Fortaleza)",
        "formatar_data(uuuuMMdd HHmmss, FHIR_DATE_TIME, zonaOrigem=America/Fortaleza, zonaDestino=UTC)"
    })
    void aceitaTransformacoesValidasDoCatalogo(String transformacao) {
        var json = """
            {"mapeamentos":[{"recurso":"Patient","toFHIR":[
              {"caminhoOrigem":"$.campo","caminhoDestino":"birthDate","tipoConversao":"TRANSFORMACAO","parametroConversao":%s,"obrigatorio":false}]}]}
            """.formatted("\"" + transformacao + "\"");
        var erros = validator.validar(parser.parse(json));
        assertTrue(erros.isEmpty(), erros.toString());
    }

    @ParameterizedTest
    @ValueSource(strings = {
        "",
        "   ",
        "inexistente",
        "formatar_data(uuuuMMdd)",
        "formatar_data(uuuuMMdd, #)",
        "formatar_data(uuuuMMdd HHmmss, FHIR_DATE_TIME, America/Inexistente)",
        "formatar_data(uuuuMMdd, FHIR_DATE_TIME)",
        "formatar_data(uuuuMMdd HHmmss, FHIR_DATE_TIME)",
        "formatar_data(uuuuMMdd HHmmss, uuuu-MM-dd HH:mm:ss, zonaDestino=UTC)",
        "formatar_data(dd/MM/yyyy, uuuu-MM-dd)",
        "formatar_data(uuuu-MM-dd, dd/MM/yyyy)",
        "formatar_data(uuuuMMdd, dd/MM/uuuu, UTC)",
        "formatar_data(uuuuMMdd, dd/MM/uuuu, zonaDestino=UTC)"
    })
    void rejeitaTransformacaoAusenteOuInvalidaEmParametroConversao(String transformacao) {
        var json = """
            {"mapeamentos":[{"recurso":"Patient","toFHIR":[
              {"caminhoOrigem":"$.campo","caminhoDestino":"birthDate","tipoConversao":"TRANSFORMACAO","parametroConversao":%s,"obrigatorio":true}]}]}
            """.formatted("\"" + transformacao + "\"");
        var erros = validator.validar(parser.parse(json));
        assertEquals(1, erros.size(), erros.toString());
        assertEquals("mapeamentos[0].toFHIR[0].parametroConversao", erros.get(0).caminho());
    }

    @Test
    void rejeitaTransformacaoComParametroNulo() {
        var json = """
            {"mapeamentos":[{"recurso":"Patient","toFHIR":[
              {"caminhoOrigem":"$.campo","caminhoDestino":"birthDate","tipoConversao":"TRANSFORMACAO","parametroConversao":null,"obrigatorio":true}]}]}
            """;
        var erros = validator.validar(parser.parse(json));
        assertEquals(1, erros.size(), erros.toString());
        assertEquals("mapeamentos[0].toFHIR[0].parametroConversao", erros.get(0).caminho());
    }

    @ParameterizedTest
    @ValueSource(strings = {"$", "$.identifier", "$.valueQuantity.value"})
    void aceitaExpressaoJsonataValidaComCaminhoOrigemDeRaizOuCampo(String caminhoOrigem) {
        var json = """
            {"mapeamentos":[{"recurso":"Observation","toLegado":[
              {"caminhoOrigem":"%s","caminhoDestino":"resultado","tipoConversao":"EXPRESSAO","parametroConversao":"$exists($valor) ? $string($valor) : $raiz.alternativo","obrigatorio":true}]}]}
            """.formatted(caminhoOrigem);
        var erros = validator.validar(parser.parse(json));
        assertTrue(erros.isEmpty(), erros.toString());
    }

    @Test
    void rejeitaExpressaoSemCaminhoOrigemOuComParametroAusenteOuMalformado() {
        var json = """
            {"mapeamentos":[{"recurso":"Observation","toLegado":[
              {"caminhoDestino":"a","tipoConversao":"EXPRESSAO","parametroConversao":"$raiz.x","obrigatorio":true},
              {"caminhoOrigem":"$","caminhoDestino":"b","tipoConversao":"EXPRESSAO","parametroConversao":null,"obrigatorio":true},
              {"caminhoOrigem":"$","caminhoDestino":"c","tipoConversao":"EXPRESSAO","parametroConversao":"   ","obrigatorio":true},
              {"caminhoOrigem":"$.x","caminhoDestino":"d","tipoConversao":"EXPRESSAO","parametroConversao":"(","obrigatorio":true},
              {"caminhoOrigem":"$.y","caminhoDestino":"e","tipoConversao":"EXPRESSAO","parametroConversao":"$substring(","obrigatorio":false}]}]}
            """;
        var erros = validator.validar(parser.parse(json));
        assertEquals(5, erros.size(), erros.toString());
        assertTrue(erros.stream().anyMatch(e -> e.caminho().equals("mapeamentos[0].toLegado[0].caminhoOrigem")));
        assertTrue(erros.stream().anyMatch(e -> e.caminho().equals("mapeamentos[0].toLegado[1].parametroConversao")));
        assertTrue(erros.stream().anyMatch(e -> e.caminho().equals("mapeamentos[0].toLegado[2].parametroConversao")));
        assertTrue(erros.stream().anyMatch(e -> e.caminho().equals("mapeamentos[0].toLegado[3].parametroConversao")));
        assertTrue(erros.stream().anyMatch(e -> e.caminho().equals("mapeamentos[0].toLegado[4].parametroConversao")));
    }

    @Test
    void validaCondicaoObrigatoriedadeDeFormaCoerenteComOMotor() {
        var json = """
            {"mapeamentos":[{"recurso":"Observation","toFHIR":[
              {"caminhoOrigem":"$.resultado","caminhoDestino":"valueQuantity.value","tipoConversao":"TRANSFORMACAO","parametroConversao":"para_decimal","obrigatorio":true,"condicaoObrigatoriedade":"situacao = 'LIBERADO'"},
              {"caminhoOrigem":"$.unidade","caminhoDestino":"valueQuantity.unit","tipoConversao":"DIRETA","parametroConversao":null,"obrigatorio":false,"condicaoObrigatoriedade":"situacao = 'LIBERADO'"},
              {"caminhoOrigem":"$.a","caminhoDestino":"x","tipoConversao":"DIRETA","parametroConversao":null,"obrigatorio":true,"condicaoObrigatoriedade":"("},
              {"caminhoOrigem":"$.b","caminhoDestino":"y","tipoConversao":"DIRETA","parametroConversao":null,"obrigatorio":true,"condicaoObrigatoriedade":"   "},
              {"caminhoOrigem":"$.c","caminhoDestino":"z","tipoConversao":"DIRETA","parametroConversao":null,"obrigatorio":false,"condicaoObrigatoriedade":"("}]}]}
            """;
        var erros = validator.validar(parser.parse(json));
        assertEquals(3, erros.size(), erros.toString());
        assertTrue(erros.stream().anyMatch(e -> e.caminho().equals("mapeamentos[0].toFHIR[2].condicaoObrigatoriedade")));
        assertTrue(erros.stream().anyMatch(e -> e.caminho().equals("mapeamentos[0].toFHIR[3].condicaoObrigatoriedade")));
        assertTrue(erros.stream().anyMatch(e -> e.caminho().equals("mapeamentos[0].toFHIR[4].condicaoObrigatoriedade")));
    }
}
