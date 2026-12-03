package br.ufs.fhirsus.config;

import static org.junit.jupiter.api.Assertions.*;

import br.ufs.fhirsus.config.domain.ConfigParser;
import br.ufs.fhirsus.config.domain.ConfigSintaxeException;
import br.ufs.fhirsus.config.domain.RequisicaoTesteInvalidaException;
import br.ufs.fhirsus.map.SentidoConversao;
import br.ufs.fhirsus.map.TipoConversao;
import java.math.BigDecimal;
import org.junit.jupiter.api.Test;

class ConfigParserTest {
    private final ConfigParser parser = new ConfigParser();

    @Test
    void jsonValidoGeraOModelo() {
        var c = parser.parse(Fixtures.ler("config-valida.json"));
        assertEquals(3, c.mapeamentos().get(0).toFHIR().size());
        assertEquals(1, c.mapeamentos().get(0).toLegado().size());
        assertEquals(TipoConversao.DOMINIO, c.mapeamentos().get(0).toFHIR().get(1).getTipoConversao());
        assertEquals("female", c.dominios().get(0).equivalencia().get("F"));
    }

    @Test
    void jsonMalformadoEErroDeSintaxe() {
        assertThrows(ConfigSintaxeException.class,
                () -> parser.parse(Fixtures.ler("config-invalida-sintaxe.json")));
    }

    @Test
    void campoDesconhecidoEErroDeSintaxe() {
        assertThrows(ConfigSintaxeException.class,
                () -> parser.parse(Fixtures.ler("config-invalida-campo-desconhecido.json")));
    }

    @Test
    void tipoConversaoDesconhecidoEErroDeSintaxe() {
        assertThrows(ConfigSintaxeException.class,
                () -> parser.parse(Fixtures.ler("config-invalida-tipo-desconhecido.json")));
    }

    @Test
    void conteudoVazioEErroDeSintaxe() {
        assertThrows(ConfigSintaxeException.class, () -> parser.parse("   "));
    }

    @Test
    void chaveRepetidaEErroDeSintaxe() {
        assertThrows(ConfigSintaxeException.class,
                () -> parser.parse("{\"mapeamentos\":[],\"mapeamentos\":[]}"));
    }

    @Test
    void parseTesteConverteOsDoisSentidosEPreservaDecimais() {
        var configValida = Fixtures.ler("config-valida.json");

        var ida = parser.parseTeste("""
                {"config":%s,"recurso":"Patient","sentido":"FHIR_PARA_LEGADO","exemploJson":{"name":[{"text":"Ana"}]}}
                """.formatted(configValida));
        assertEquals("Patient", ida.recurso());
        assertEquals(SentidoConversao.TO_LEGADO, ida.sentido());
        assertEquals("Ana", ida.exemploJson().at("/name/0/text").asString());

        var volta = parser.parseTeste("""
                {"config":%s,"recurso":"Observation","sentido":"LEGADO_PARA_FHIR","exemploJson":{"resultado":92.4}}
                """.formatted(configValida));
        assertEquals("Observation", volta.recurso());
        assertEquals(SentidoConversao.TO_FHIR, volta.sentido());
        assertEquals(new BigDecimal("92.4"), volta.exemploJson().get("resultado").decimalValue());
    }

    @Test
    void parseTesteRejeitaCamposAusentesSentidoInvalidoOuPropriedadeDesconhecida() {
        var incompleta = assertThrows(RequisicaoTesteInvalidaException.class,
                () -> parser.parseTeste("{\"config\":null,\"recurso\":\" \",\"sentido\":\"INVALIDO\",\"exemploJson\":[]}"));
        assertEquals(4, incompleta.getErros().size());

        assertThrows(ConfigSintaxeException.class,
                () -> parser.parseTeste("{\"extra\":1}"));
    }

    @Test
    void parseTesteRejeitaConteudoVazioOuExemploJsonAcimaDoLimite() {
        assertThrows(ConfigSintaxeException.class, () -> parser.parseTeste(null));
        assertThrows(ConfigSintaxeException.class, () -> parser.parseTeste("   "));

        var configValida = Fixtures.ler("config-valida.json");
        var textoGrande = "a".repeat(1_000_001);
        var requisicaoExemploGrande = """
                {"config":%s,"recurso":"Patient","sentido":"FHIR_PARA_LEGADO","exemploJson":{"texto":"%s"}}
                """.formatted(configValida, textoGrande);
        var exExemplo = assertThrows(ConfigSintaxeException.class,
                () -> parser.parseTeste(requisicaoExemploGrande));
        assertTrue(exExemplo.getMessage().contains("exemploJson"));

        var requisicaoTotalGrande = """
                {"config":%s,"recurso":"Patient","sentido":"FHIR_PARA_LEGADO","exemploJson":{"texto":"%s"}}
                """.formatted(configValida, "b".repeat(2_100_001));
        assertThrows(ConfigSintaxeException.class,
                () -> parser.parseTeste(requisicaoTotalGrande));
    }
}
