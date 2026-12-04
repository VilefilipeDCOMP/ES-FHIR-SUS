package br.ufs.fhirsus.map;

import java.math.BigDecimal;
import java.time.Duration;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.Callable;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.RegisterExtension;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import tools.jackson.databind.json.JsonMapper;

import static br.ufs.fhirsus.map.FalhaConversao.Codigo.*;
import static br.ufs.fhirsus.map.SentidoConversao.TO_FHIR;
import static br.ufs.fhirsus.map.TipoConversao.*;
import static org.junit.jupiter.api.Assertions.*;

class RegrasAvancadasTest {

    private static final JsonMapper JSON = JsonMapper.builder().build();
    private final MotorConversao motor = new MotorConversao();

    @RegisterExtension
    final RelatorioConversao relatorio = new RelatorioConversao();

    @ParameterizedTest
    @CsvSource({
            "apenas_numeros, 00-12, 0012",
            "' apenas_numeros ', 00-12, 0012",
            "'formatar_data(dd/MM/uuuu, uuuu-MM-dd)', 29/02/2024, 2024-02-29",
            "'formatar_data(uuuu-MM-dd, \"dd/MM/uuuu''y''\")', 2024-02-29, 29/02/2024y",
            "'formatar_data(uuuu-MM-dd, dd/MM/uuuu)', 2024-02-29, 29/02/2024",
            "'formatar_data(dd/MM/uuuu HH:mm:ssXXX, FHIR_DATE_TIME)', 29/02/2024 09:30:00-03:00, 2024-02-29T09:30:00-03:00",
            "'formatar_data(FHIR_DATE_TIME, dd/MM/uuuu HH:mm:ssXXX)', 2024-02-29T09:30:00-03:00, 29/02/2024 09:30:00-03:00",
            "'formatar_data(dd/MM/uuuu HH:mm:ss.SSSSSSSSSXXX, FHIR_DATE_TIME)', "
                    + "01/03/2024 02:04:05.123456789+05:30, 2024-03-01T02:04:05.123456789+05:30",
            "'formatar_data(FHIR_DATE_TIME, dd/MM/uuuu HH:mm:ss.SSSSSSSSSXXX)', "
                    + "2024-03-01T02:04:05.123456789+05:30, 01/03/2024 02:04:05.123456789+05:30",
            "'formatar_data(uuuuMMdd[ HHmmss], dd/MM/uuuu[ HH:mm:ssXXX], UTC)', 20260115, 15/01/2026",
            "'formatar_data(uuuuMMdd[ HHmmss], dd/MM/uuuu[ HH:mm:ssXXX], UTC)', 20260115 093000, 15/01/2026 09:30:00Z",
            "'formatar_data(uuuuMMdd, dd/MM/uuuu)', 20240229, 29/02/2024",
            "'formatar_data(MM/dd/uuuu, uuuuMMdd)', 02/29/2024, 20240229",
            "'formatar_data(uuuuMMdd, \"uuuu,MM(dd)\")', 20240229, '2024,02(29)'",
            "'formatar_data(uuuuMMdd HHmmss, FHIR_DATE_TIME, America/Fortaleza)', "
                    + "20260115 093000, 2026-01-15T09:30:00-03:00",
            "'formatar_data(FHIR_DATE_TIME, uuuuMMdd HHmmss, zonaDestino=America/Fortaleza)', "
                    + "2026-01-15T02:30:00Z, 20260114 233000",
            "'formatar_data(uuuuMMdd HHmmss.SSSXXX, FHIR_DATE_TIME, UTC)', "
                    + "20260115 093000.125+05:30, 2026-01-15T09:30:00.125+05:30",
            "'formatar_data(uuuuMMdd HHmmss, dd/MM/uuuu HH:mm:ss)', 20260115 093000, 15/01/2026 09:30:00",
            "'formatar_data(uuuuMMdd HHmmss, FHIR_DATE_TIME, zonaOrigem=America/Fortaleza, zonaDestino=UTC)', "
                    + "20260115 093000, 2026-01-15T12:30:00Z",
            "'formatar_data(uuuu-LL-dd, dd/MM/uuuu)', 2024-02-29, 29/02/2024",
            "'formatar_data(uuuu-DDD, dd/MM/uuuu)', 2024-060, 29/02/2024",
            "'formatar_data(YYYY-''W''ww-e, uuuu-MM-dd)', 2024-W09-5, 2024-02-29",
            "'formatar_data(YYYY-''W''ww-E, uuuu-MM-dd)', 2024-W09-Thu, 2024-02-29",
            "'formatar_data(YYYY-''W''ww-c, uuuu-MM-dd)', 2024-W09-5, 2024-02-29",
            "'formatar_data(uuuu-MM-dd hh:mm B, uuuu-MM-dd HH:mm)', 2024-02-29 09:30 PM, 2024-02-29 21:30",
            "'formatar_data(uuuu-MM-dd hh:mm B, FHIR_DATE_TIME, UTC)', 2024-02-29 09:30 AM, 2024-02-29T09:30:00Z",
            "'formatar_data(uuuu-MM-dd HH:mm, uuuu-MM-dd hh:mm B)', 2024-02-29 21:30, 2024-02-29 09:30 PM",
            "'formatar_data(uuuuMMdd[ HHmmss], dd/MM/uuuu[ hh:mm B])', 20260115, 15/01/2026",
            "'formatar_data(uuuuMMdd[ HHmmss], dd/MM/uuuu[ hh:mm B])', 20260115 213000, 15/01/2026 09:30 PM"
    })
    void aplicaTransformacaoTextualDoCatalogo(String nome, String entrada, String esperado) {
        verificaTransformacaoTextual(nome, entrada, esperado);
    }

    @Test
    void aplicaFormatacaoTemporalComAnoDaEra() {
        var formato = DateTimeFormatter.ofPattern("dd/MM/yyyy G", Locale.ROOT);
        var formatoOrdinal = DateTimeFormatter.ofPattern("yyyy-DDD G", Locale.ROOT);
        var data = LocalDate.of(2024, 2, 29);

        verificaTransformacaoTextual("formatar_data(dd/MM/yyyy G, uuuu-MM-dd)", data.format(formato), "2024-02-29");
        verificaTransformacaoTextual("formatar_data(yyyy-DDD G, uuuu-MM-dd)", data.format(formatoOrdinal), "2024-02-29");
    }

    private void verificaTransformacaoTextual(String nome, String entrada, String esperado) {
        // Arrange
        var regra = new RegraCampo("$.origem", "saida", TRANSFORMACAO, nome, true);
        var configuracao = config(regra);
        var payload = JSON.createObjectNode().put("origem", entrada);
        var saidaEsperada = JSON.createObjectNode().put("saida", esperado);

        // Act
        var resultado = motor.converter(payload, "Observation", TO_FHIR, configuracao);

        // Assert
        relatorio.conversao(payload, saidaEsperada, resultado);
        assertEquals(saidaEsperada, resultado);
    }

    @ParameterizedTest
    @ValueSource(strings = {"42.125", "42,125"})
    void gravaDecimalComoNumeroJson(String texto) {
        // Arrange
        var regra = new RegraCampo("$.origem", "saida", TRANSFORMACAO, " para_decimal ", true);
        var configuracao = config(regra);
        var entrada = JSON.createObjectNode().put("origem", texto);
        var esperado = new BigDecimal("42.125");

        // Act
        var resultado = motor.converter(entrada, "Observation", TO_FHIR, configuracao);

        // Assert
        relatorio.conversao(entrada, JSON.createObjectNode().put("saida", esperado), resultado);
        var valor = resultado.get("saida");
        assertTrue(valor.isNumber());
        assertEquals(esperado, valor.decimalValue());
    }

    @ParameterizedTest
    @CsvSource({
            "'formatar_data(dd/MM/uuuu, uuuu-MM-dd)', 31/02/2024",
            "'formatar_data(uuuu-MM-dd, dd/MM/uuuu)', 2023-02-29",
            "'formatar_data(dd/MM/uuuu HH:mm:ssXXX, FHIR_DATE_TIME)', 31/02/2024 09:30:00-03:00",
            "'formatar_data(uuuuMMdd[ HHmmss], FHIR_DATE_TIME, UTC)', 20260115",
            "'formatar_data(FHIR_DATE_TIME, dd/MM/uuuu HH:mm:ssXXX)', 2024-02-29T09:30:00.-03:00",
            "'formatar_data(FHIR_DATE_TIME, dd/MM/uuuu HH:mm:ssXXX)', 2024-02-29T24:30:00-03:00",
            "'formatar_data(FHIR_DATE_TIME, dd/MM/uuuu HH:mm:ssXXX)', 2024-02-29T09:30:00",
            "'formatar_data(FHIR_DATE_TIME, dd/MM/uuuu HH:mm:ssXXX)', 2024-02-29T09:30Z",
            "para_decimal, '1.234,56'",
            "'formatar_data(uuuuMMdd, dd/MM/uuuu)', 20230229",
            "'formatar_data(uuuuMMdd HHmmss[XXX], FHIR_DATE_TIME)', 20260115 093000",
            "'formatar_data(uuuuMMdd HHmmss, FHIR_DATE_TIME, America/New_York)', 20240310 023000",
            "'formatar_data(uuuuMMdd HHmmss, FHIR_DATE_TIME, America/New_York)', 20241103 013000",
            "'formatar_data(uuuuMMdd HHmmssXXX, FHIR_DATE_TIME)', 20260115 093000+15:00"
    })
    void rejeitaValorIncompativelComATransformacao(String nome, String entrada) {
        // Arrange
        var regra = new RegraCampo("$.origem", "saida", TRANSFORMACAO, nome, true);
        var configuracao = config(regra);
        var payload = JSON.createObjectNode().put("origem", entrada);

        // Act
        var falha = assertThrows(FalhaConversao.class,
                () -> motor.converter(payload, "Observation", TO_FHIR, configuracao));

        // Assert
        relatorio.falha(payload, VALOR_INVALIDO, "$.origem", falha);
        assertEquals(VALOR_INVALIDO, falha.getCodigo());
        assertEquals("$.origem", falha.getCaminho());
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "inexistente",
            "formatar_data(uuuuMMdd)",
            "formatar_data(uuuuMMdd, dd/MM/uuuu,)",
            "formatar_data(uuuuMMdd, \"dd/MM/uuuu)",
            "formatar_data(uuuuMMdd, #)",
            "formatar_data(uuuuMMdd HHmmss, FHIR_DATE_TIME, America/Inexistente)",
            "formatar_data(uuuuMMdd HHmmss, FHIR_DATE_TIME, UTC, zonaOrigem=UTC)",
            "formatar_data(uuuuMMdd, FHIR_DATE_TIME)",
            "formatar_data(uuuuMMdd, FHIR_DATE_TIME, UTC)",
            "formatar_data(uuuuMMdd HHmmss, FHIR_DATE_TIME)",
            "formatar_data(uuuuMMdd HHmmss, uuuu-MM-dd HH:mm:ss, zonaDestino=UTC)",
            "formatar_data(uuuuMMdd HHmmss, uuuu-MM-dd'T'HH:mm:ssXXX)",
            "formatar_data(uuuu-MM-dd'T'HH:mm:ss'Z', FHIR_DATE_TIME)",
            "formatar_data(dd/MM/yyyy, uuuu-MM-dd)",
            "formatar_data(uuuu-MM-dd, dd/MM/yyyy)",
            "formatar_data(dd/MM/yyyy[ G], uuuu-MM-dd)",
            "formatar_data([dd/MM/yyyy] [G], uuuu-MM-dd)",
            "formatar_data(uuuuMMdd, dd/MM/uuuu, UTC)",
            "formatar_data(uuuuMMdd, dd/MM/uuuu, zonaDestino=UTC)",
            "formatar_data(uuuuMMdd, dd/MM/uuuu HH:mm:ss)",
            "formatar_data(HH:mm:ss, HH:mm)",
            "formatar_data(uuuu-MM-dd hh:mm:ss, FHIR_DATE_TIME, UTC)",
            "formatar_data(uuuu-dd, dd/MM/uuuu)",
            "formatar_data(uuuu-MM, dd/MM/uuuu)",
            "formatar_data(MM-dd, dd/MM/uuuu)",
            "formatar_data(YYYY-MM-dd, uuuu-MM-dd)",
            "formatar_data(YYYY-DDD, uuuu-MM-dd)",
            "formatar_data(uuuu-ww-e, uuuu-MM-dd)",
            "formatar_data(uuuu-MM-EEE, uuuu-MM-dd)",
            "formatar_data(uuuu-MM-e, uuuu-MM-dd)",
            "formatar_data(uuuu-MM-c, uuuu-MM-dd)",
            "formatar_data([uuuu]-MM-dd, dd/MM/uuuu)",
            "formatar_data(uuuu-[MM]-dd, dd/MM/uuuu)",
            "formatar_data(uuuu-MM-[dd], dd/MM/uuuu)",
            "formatar_data([yyyy G]-MM-dd, dd/MM/uuuu)",
            "formatar_data([yyyy]-MM-dd G, dd/MM/uuuu)",
            "formatar_data(uuuu-[DDD], dd/MM/uuuu)",
            "formatar_data([YYYY]-'W'ww-e, uuuu-MM-dd)",
            "formatar_data(YYYY-'W'[ww]-e, uuuu-MM-dd)",
            "formatar_data(YYYY-'W'ww-[e], uuuu-MM-dd)",
            "formatar_data(uuuu-MM-dd B, uuuu-MM-dd HH:mm)",
            "formatar_data(uuuu-MM-dd B, FHIR_DATE_TIME, UTC)",
            "formatar_data(uuuu-MM-dd, uuuu-MM-dd B)",
            "formatar_data(uuuu-MM-dd hh:mm[ B], uuuu-MM-dd HH:mm)"
    })
    void rejeitaConfiguracaoInvalidaMesmoComEntradaOpcionalAusente(String parametro) {
        // Arrange
        var regra = new RegraCampo("$.origem", "saida", TRANSFORMACAO, parametro, false);
        var configuracao = config(regra);
        var entrada = JSON.createObjectNode();

        // Act
        var falha = assertThrows(FalhaConversao.class,
                () -> motor.converter(entrada, "Observation", TO_FHIR, configuracao));

        // Assert
        relatorio.falha(entrada, CONFIGURACAO_INVALIDA, "saida", falha);
        assertEquals(CONFIGURACAO_INVALIDA, falha.getCodigo());
        assertEquals("saida", falha.getCaminho());
    }

    @Test
    void expressaoUsaValorRaizERegex() {
        // Arrange
        var regra = new RegraCampo("$.codigo", "saida", EXPRESSAO,
                "$replace($valor, /[^0-9]/, '') & '-' & $raiz.pedido", true);
        var configuracao = config(regra);
        var entrada = JSON.readTree("""
                {"codigo":"LAB-042","pedido":"PED-001"}
                """);
        var esperado = JSON.readTree("""
                {"saida":"042-PED-001"}
                """);

        // Act
        var resultado = motor.converter(entrada, "Observation", TO_FHIR, configuracao);

        // Assert
        relatorio.conversao(entrada, esperado, resultado);
        assertEquals(esperado, resultado);
    }

    @Test
    void expressaoFiltraArrayNoContextoDaRaiz() {
        // Arrange
        var regra = new RegraCampo("$", "saida", EXPRESSAO,
                "identifier[system = 'urn:pedido'].value", true);
        var configuracao = config(regra);
        var entrada = JSON.readTree("""
                {"identifier":[{"system":"urn:paciente","value":"PAC-001"},
                               {"system":"urn:pedido","value":"PED-001"}]}
                """);
        var esperado = JSON.readTree("""
                {"saida":"PED-001"}
                """);

        // Act
        var resultado = motor.converter(entrada, "Observation", TO_FHIR, configuracao);

        // Assert
        relatorio.conversao(entrada, esperado, resultado);
        assertEquals(esperado, resultado);
    }

    @Test
    void expressaoDistingueOrigemAusenteDeNuloExplicito() {
        // Arrange
        var regra = new RegraCampo("$.codigo", "saida", EXPRESSAO,
                "$exists($valor) ? ($valor = null ? 'nulo' : $valor) : $raiz.alternativo", true);
        var configuracao = config(regra);
        var entradaSemCodigo = JSON.readTree("""
                {"alternativo":"PED-001"}
                """);
        var entradaComCodigoNulo = JSON.readTree("""
                {"codigo":null,"alternativo":"PED-001"}
                """);
        var esperadoSemCodigo = JSON.createObjectNode().put("saida", "PED-001");
        var esperadoComCodigoNulo = JSON.createObjectNode().put("saida", "nulo");

        // Act
        var resultadoSemCodigo = motor.converter(entradaSemCodigo, "Observation", TO_FHIR, configuracao);
        var resultadoComCodigoNulo = motor.converter(entradaComCodigoNulo, "Observation", TO_FHIR, configuracao);

        // Assert
        relatorio.conversao(entradaSemCodigo, esperadoSemCodigo, resultadoSemCodigo);
        relatorio.conversao(entradaComCodigoNulo, esperadoComCodigoNulo, resultadoComCodigoNulo);
        assertEquals(esperadoSemCodigo, resultadoSemCodigo);
        assertEquals(esperadoComCodigoNulo, resultadoComCodigoNulo);
    }

    @ParameterizedTest
    @ValueSource(strings = {"false", "0", "['A', 'B']", "{\"valor\": 0}"})
    void preservaOTipoJsonDoResultadoDaExpressao(String expressao) {
        // Arrange
        var regra = new RegraCampo("$", "saida", EXPRESSAO, expressao, true);
        var configuracao = config(regra);
        var entrada = JSON.createObjectNode();
        var esperado = JSON.readTree("{\"saida\":" + expressao.replace('\'', '"') + "}");

        // Act
        var resultado = motor.converter(entrada, "Observation", TO_FHIR, configuracao);

        // Assert
        relatorio.conversao(entrada, esperado, resultado);
        assertEquals(esperado, resultado);
    }

    @Test
    void informaSintaxeInvalidaComOCaminhoDaRegra() {
        // Arrange
        var regra = new RegraCampo("$", "saida", EXPRESSAO, "(", true);
        var configuracao = config(regra);
        var entrada = JSON.createObjectNode();

        // Act
        var falha = assertThrows(FalhaConversao.class,
                () -> motor.converter(entrada, "Observation", TO_FHIR, configuracao));

        // Assert
        relatorio.falha(entrada, CONFIGURACAO_INVALIDA, "saida", falha);
        assertEquals(CONFIGURACAO_INVALIDA, falha.getCodigo());
        assertEquals("saida", falha.getCaminho());
    }

    @ParameterizedTest
    @ValueSource(strings = {"$number('texto')", "[1..40000]",
            "($f := function($n){$n > 0 ? 1 + $f($n - 1) : 0}; $f(1000))",
            "$eval('1 + 1')"})
    void informaFalhaDeExecucaoNoCaminhoDeDestino(String expressao) {
        // Arrange
        var regra = new RegraCampo("$", "saida", EXPRESSAO, expressao, true);
        var configuracao = config(regra);
        var entrada = JSON.createObjectNode();

        // Act
        var falha = assertThrows(FalhaConversao.class,
                () -> motor.converter(entrada, "Observation", TO_FHIR, configuracao));

        // Assert
        relatorio.falha(entrada, VALOR_INVALIDO, "saida", falha);
        assertEquals(VALOR_INVALIDO, falha.getCodigo());
        assertEquals("saida", falha.getCaminho());
    }

    @Test
    void interrompeExpressaoRecursivaSemTermino() {
        // Arrange
        var regra = new RegraCampo("$", "saida", EXPRESSAO, "($f := function(){$f()}; $f())", true);
        var configuracao = config(regra);
        var entrada = JSON.createObjectNode();
        var limite = Duration.ofSeconds(5);

        // Act
        var falha = assertTimeoutPreemptively(limite, () -> assertThrows(FalhaConversao.class,
                () -> motor.converter(entrada, "Observation", TO_FHIR, configuracao)));

        // Assert
        relatorio.falha(entrada, VALOR_INVALIDO, "saida", falha);
        assertEquals(VALOR_INVALIDO, falha.getCodigo());
        assertEquals("saida", falha.getCaminho());
    }

    @Test
    void exigeValorSomenteQuandoACondicaoForVerdadeira() {
        // Arrange
        var regra = new RegraCampo("$.origem", "saida", DIRETA, null, true, "situacao = 'LIBERADO'");
        var configuracao = config(regra);
        var liberadoSemOrigem = JSON.readTree("""
                {"situacao":"LIBERADO"}
                """);
        var pendenteSemOrigem = JSON.readTree("""
                {"situacao":"PENDENTE"}
                """);
        var pendenteComOrigem = JSON.readTree("""
                {"situacao":"PENDENTE","origem":0}
                """);
        var esperadoSemOrigem = JSON.createObjectNode();
        var esperadoComOrigem = JSON.createObjectNode().put("saida", 0);

        // Act
        var falha = assertThrows(FalhaConversao.class,
                () -> motor.converter(liberadoSemOrigem, "Observation", TO_FHIR, configuracao));
        var resultadoSemOrigem = motor.converter(pendenteSemOrigem, "Observation", TO_FHIR, configuracao);
        var resultadoComOrigem = motor.converter(pendenteComOrigem, "Observation", TO_FHIR, configuracao);

        // Assert
        relatorio.falha(liberadoSemOrigem, CAMPO_OBRIGATORIO, "saida", falha);
        relatorio.conversao(pendenteSemOrigem, esperadoSemOrigem, resultadoSemOrigem);
        relatorio.conversao(pendenteComOrigem, esperadoComOrigem, resultadoComOrigem);
        assertEquals(CAMPO_OBRIGATORIO, falha.getCodigo());
        assertEquals("saida", falha.getCaminho());
        assertEquals(esperadoSemOrigem, resultadoSemOrigem);
        assertEquals(esperadoComOrigem, resultadoComOrigem);
    }

    @ParameterizedTest
    @ValueSource(strings = {"'true'", "1", "null", "campoAusente", "$number('texto')"})
    void rejeitaCondicaoInvalidaMesmoComDestinoPreenchido(String condicao) {
        // Arrange
        var regra = new RegraCampo("$.origem", "saida", DIRETA, null, true, condicao);
        var configuracao = config(regra);
        var entrada = JSON.createObjectNode().put("origem", "valor");

        // Act
        var falha = assertThrows(FalhaConversao.class,
                () -> motor.converter(entrada, "Observation", TO_FHIR, configuracao));

        // Assert
        relatorio.falha(entrada, VALOR_INVALIDO, "saida", falha);
        assertEquals(VALOR_INVALIDO, falha.getCodigo());
        assertEquals("saida", falha.getCaminho());
    }

    @Test
    void informaSintaxeInvalidaDaCondicaoComoErroDeConfiguracao() {
        // Arrange
        var regra = new RegraCampo("$", "saida", DIRETA, null, true, "(");
        var configuracao = config(regra);
        var entrada = JSON.createObjectNode();

        // Act
        var falha = assertThrows(FalhaConversao.class,
                () -> motor.converter(entrada, "Observation", TO_FHIR, configuracao));

        // Assert
        relatorio.falha(entrada, CONFIGURACAO_INVALIDA, "saida", falha);
        assertEquals(CONFIGURACAO_INVALIDA, falha.getCodigo());
        assertEquals("saida", falha.getCaminho());
    }

    @Test
    void ignoraCondicaoQuandoObrigatorioForFalso() {
        // Arrange
        var regra = new RegraCampo("$.origem", "saida", DIRETA, null, false, "(");
        var configuracao = config(regra);
        var entrada = JSON.createObjectNode();
        var esperado = JSON.createObjectNode();

        // Act
        var resultado = motor.converter(entrada, "Observation", TO_FHIR, configuracao);

        // Assert
        relatorio.conversao(entrada, esperado, resultado);
        assertEquals(esperado, resultado);
    }

    @Test
    void leCondicaoOpcionalDoJsonEDeserializaRegrasAntigas() {
        // Arrange
        String jsonComCondicao = """
                {"caminhoOrigem":"$.origem","caminhoDestino":"saida","tipoConversao":"DIRETA",
                 "obrigatorio":true,"condicaoObrigatoriedade":"false"}
                """;
        String jsonSemCondicao = """
                {"caminhoOrigem":"$.origem","caminhoDestino":"saida","tipoConversao":"DIRETA",
                 "obrigatorio":true}
                """;
        var entrada = JSON.createObjectNode();
        var esperado = JSON.createObjectNode();

        // Act
        var regra = JSON.readValue(jsonComCondicao, RegraCampo.class);
        var anterior = JSON.readValue(jsonSemCondicao, RegraCampo.class);
        var resultado = motor.converter(entrada, "Observation", TO_FHIR, config(regra));
        var configAnterior = config(anterior);
        var falha = assertThrows(FalhaConversao.class,
                () -> motor.converter(entrada, "Observation", TO_FHIR, configAnterior));

        // Assert
        relatorio.conversao(entrada, esperado, resultado);
        relatorio.falha(entrada, CAMPO_OBRIGATORIO, null, falha);
        assertEquals("false", regra.getCondicaoObrigatoriedade());
        assertNull(anterior.getCondicaoObrigatoriedade());
        assertEquals(esperado, resultado);
        assertEquals(CAMPO_OBRIGATORIO, falha.getCodigo());
    }

    @Test
    void reutilizaInstanciasCompiladasDeJsonataEFormatadorTemporal() {
        var expr1 = AvaliadorJsonata.compilar("($exists($valor) and $valor != null) ? $string($valor) : null");
        var expr2 = AvaliadorJsonata.compilar("($exists($valor) and $valor != null) ? $string($valor) : null");
        assertSame(expr1, expr2);

        var fmt1 = CatalogoTransformacoes.resolver("formatar_data(uuuuMMdd HHmmss, FHIR_DATE_TIME, America/Fortaleza)");
        var fmt2 = CatalogoTransformacoes.resolver(" formatar_data(uuuuMMdd HHmmss, FHIR_DATE_TIME, America/Fortaleza) ");
        assertSame(fmt1, fmt2);
    }

    @Test
    void executaRegrasAvancadasEmParaleloComIsolamentoDeEstado() throws Exception {
        // Arrange
        var dominio = new DominioValores("status_resultado", Map.of("LIBERADO", "final", "PARCIAL", "preliminary"));
        var configuracao = new MapeamentoConfig(
                List.of(new Mapeamento("Observation", List.of(), List.of(
                        new RegraCampo("$.situacao", "status", DOMINIO, "status_resultado", true),
                        new RegraCampo("$.coleta", "effectiveDateTime", TRANSFORMACAO,
                                "formatar_data(uuuuMMdd HHmmss, FHIR_DATE_TIME, zonaOrigem=America/Fortaleza, zonaDestino=UTC)",
                                true),
                        new RegraCampo("$.resultado", "valueQuantity.value", TRANSFORMACAO, "para_decimal",
                                true, "situacao = 'LIBERADO'"),
                        new RegraCampo("$.codigo", "identifier[0].value", EXPRESSAO,
                                "$replace($valor, /[^0-9]/, '') & '-' & $raiz.lote", true),
                        new RegraCampo("$", "recursao", EXPRESSAO,
                                "($f := function($n){$n > 0 ? 1 + $f($n - 1) : 0}; $f(passos))", true)
                ))),
                List.of(dominio));

        int threads = 8;
        int iteracoes = 40;
        var barreira = new CyclicBarrier(threads);
        var executor = Executors.newFixedThreadPool(threads);
        try {
            List<Callable<Void>> tarefas = new ArrayList<>();
            for (int t = 0; t < threads; t++) {
                final int tid = t;
                tarefas.add(() -> {
                    barreira.await(10, TimeUnit.SECONDS);
                    for (int i = 0; i < iteracoes; i++) {
                        boolean liberado = (tid + i) % 2 == 0;
                        int passos = (tid + i) % 6 + 1;
                        int hora = 10 + (i % 10);
                        int minuto = 10 + (tid % 10);
                        String coleta = String.format("20260115 %02d%02d00", hora, minuto);
                        String coletaUtcEsperada = String.format("2026-01-15T%02d:%02d:00Z", hora + 3, minuto);

                        var entrada = JSON.createObjectNode()
                                .put("situacao", liberado ? "LIBERADO" : "PARCIAL")
                                .put("coleta", coleta)
                                .put("codigo", "LAB-" + tid + "-" + i)
                                .put("lote", "L" + tid)
                                .put("passos", passos);
                        if (liberado) {
                            entrada.put("resultado", tid + "," + (i % 9 + 1));
                        }

                        var saida = motor.converter(entrada, "Observation", TO_FHIR, configuracao);

                        assertEquals(liberado ? "final" : "preliminary", saida.path("status").asText());
                        assertEquals(coletaUtcEsperada, saida.path("effectiveDateTime").asText());
                        assertEquals(tid + "" + i + "-L" + tid, saida.at("/identifier/0/value").asText());
                        assertEquals(passos, saida.path("recursao").asInt());
                        if (liberado) {
                            assertEquals(new BigDecimal(tid + "." + (i % 9 + 1)),
                                    saida.at("/valueQuantity/value").decimalValue());
                        } else {
                            assertFalse(saida.has("valueQuantity"));
                        }
                    }
                    return null;
                });
            }
            for (var futuro : executor.invokeAll(tarefas, 30, TimeUnit.SECONDS)) {
                futuro.get();
            }
        } finally {
            executor.shutdownNow();
        }
    }

    private MapeamentoConfig config(RegraCampo regra) {
        var mapeamento = new Mapeamento("Observation", List.of(), List.of(regra));
        return new MapeamentoConfig(List.of(mapeamento), List.of());
    }
}
