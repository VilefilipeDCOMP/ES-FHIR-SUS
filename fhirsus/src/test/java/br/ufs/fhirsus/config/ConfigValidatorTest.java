package br.ufs.fhirsus.config;

import static org.junit.jupiter.api.Assertions.*;

import br.ufs.fhirsus.config.domain.ConfigParser;
import br.ufs.fhirsus.config.domain.ConfigValidator;
import br.ufs.fhirsus.config.domain.ErroValidacao;
import br.ufs.fhirsus.map.DominioValores;
import br.ufs.fhirsus.map.Mapeamento;
import br.ufs.fhirsus.map.MapeamentoConfig;
import br.ufs.fhirsus.map.MotorConversao;
import br.ufs.fhirsus.map.RegraCampo;
import br.ufs.fhirsus.map.SentidoConversao;
import br.ufs.fhirsus.map.TipoConversao;
import java.io.IOException;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import tools.jackson.databind.json.JsonMapper;

class ConfigValidatorTest {
    private final ConfigParser parser = new ConfigParser();
    private final ConfigValidator validator = new ConfigValidator();

    @Test
    void configValidaNaoTemErros() {
        assertTrue(validator.validar(parser.parse(Fixtures.ler("config-valida.json"))).isEmpty());
    }

    @Test
    void validaReferenciaEUnicidadeDoDominioAposRemoverEspacos() {
        var config = parser.parse(Fixtures.ler("config-valida.json")
                .replace("\"nome\": \"sexo\"", "\"nome\": \" sexo \"")
                .replace("\"parametroConversao\": \"sexo\"", "\"parametroConversao\": \"\\tsexo \""));
        assertTrue(validator.validar(config).isEmpty());

        var duplicado = new DominioValores("sexo", Map.of("M", "male"));
        var comDuplicado = new MapeamentoConfig(config.mapeamentos(), List.of(config.dominios().get(0), duplicado));
        assertEquals(List.of(new ErroValidacao("dominios[1].nome", "duplicado: sexo")),
                validator.validar(comDuplicado));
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
              {"caminhoOrigem":"paciente.nome","caminhoDestino":"name[0]","tipoConversao":"DIRETA","parametroConversao":null,"obrigatorio":true},
              {"caminhoOrigem":"$.b","caminhoDestino":"name[0].text","tipoConversao":"DIRETA","parametroConversao":null,"obrigatorio":true}]}]}
            """;
        var erros = validator.validar(parser.parse(json));
        assertTrue(erros.stream().anyMatch(e -> e.caminho().endsWith("[0].caminhoOrigem")));
        assertTrue(erros.stream().anyMatch(e -> e.caminho().endsWith("[1].caminhoDestino")
                && e.mensagem().contains("duplicado ou incompatível")));
    }

    @Test
    void rejeitaCaminhoFhirInexistenteNosDoisSentidos() {
        var config = parser.parse("""
            {"mapeamentos":[{"recurso":"Observation","toLegado":[
              {"caminhoOrigem":"$.code.coding[0].codigoInexistente","caminhoDestino":"resultado.codigo","tipoConversao":"DIRETA","obrigatorio":true}
            ],"toFHIR":[
              {"caminhoOrigem":"$.resultado.valor","caminhoDestino":"valueQuantity.valorInexistente","tipoConversao":"DIRETA","obrigatorio":true}
            ]}]}
            """);

        var erros = validator.validar(config);
        assertEquals(List.of("mapeamentos[0].toLegado[0].caminhoOrigem", "mapeamentos[0].toFHIR[0].caminhoDestino"),
                erros.stream().map(e -> e.caminho()).toList());
        assertTrue(erros.get(0).mensagem().contains("codigoInexistente"));
        assertTrue(erros.get(1).mensagem().contains("valorInexistente"));
    }

    @ParameterizedTest
    @CsvSource({
        "ServiceRequest, identifier",
        "Patient, name[0].given[0]",
        "Patient, _birthDate.extension[0].valueString",
        "Patient, name[0]._given[0].id",
        "Patient, contained[0].resourceType",
        "Observation, component[0].valueQuantity.value",
        "Observation, component[0].referenceRange[0].low.value",
        "Observation, _valueString.extension[0].url",
        "Observation, extension[0].valuePositiveInt",
        "Specimen, collection.collectedPeriod.start",
        "DiagnosticReport, resourceType"
    })
    void aceitaCaminhosDaRepresentacaoJsonR4(String recurso, String caminho) {
        var erros = validator.validar(configComCaminhoFhir(recurso, caminho));
        assertTrue(erros.isEmpty(), erros.toString());
    }

    @ParameterizedTest
    @CsvSource({
        "Observation, valueReference.reference",
        "Observation, valueString.value",
        "Observation, code.coding.code",
        "Observation, code[0].text",
        "Observation, code.coding[0][0].code",
        "Observation, resourceType.codigo",
        "Patient, identifier[0].resourceType",
        "Patient, _name[0].id",
        "Specimen, collection.collectedTiming"
    })
    void rejeitaCaminhosIncompativeisComARepresentacaoJsonR4(String recurso, String caminho) {
        var erros = validator.validar(configComCaminhoFhir(recurso, caminho));
        assertEquals(2, erros.size(), erros.toString());
        assertEquals("mapeamentos[0].toLegado[0].caminhoOrigem", erros.get(0).caminho());
        assertEquals("mapeamentos[0].toFHIR[0].caminhoDestino", erros.get(1).caminho());
    }

    private MapeamentoConfig configComCaminhoFhir(String recurso, String caminho) {
        var paraLegado = new RegraCampo("$." + caminho, "exame.dado", TipoConversao.DIRETA, null, true);
        var paraFhir = new RegraCampo("$.exame.dado", caminho, TipoConversao.DIRETA, null, true);
        return new MapeamentoConfig(List.of(new Mapeamento(recurso, List.of(paraLegado), List.of(paraFhir))), List.of());
    }

    @ParameterizedTest
    @ValueSource(strings = {
        "mapeamento-mvp-sintetico.json",
        "exemplos-mapeamento-mvp.json",
        "fixtures/mapeamento-demo-sintetico.json",
        "fixtures/mapeamento-p3-legado.json"
    })
    void mapeamentosSinteticosTemUmaUnicaFonteNoClasspath(String recursoClasspath) {
        var recursos = getClass().getClassLoader().resources(recursoClasspath).toList();
        assertEquals(1, recursos.size(), recursos.toString());
    }

    @ParameterizedTest
    @ValueSource(strings = {
        "mapeamento-p3-sintetico.json",
        "mapeamento-p3-legado.json",
        "mapeamento-demo-sintetico.json",
        "fixtures/mapeamento-mvp-sintetico.json",
        "fixtures/exemplos-mapeamento-mvp.json"
    })
    void naoExisteMapeamentoSinteticoNoLocalAntigoOuDuplicado(String caminho) {
        var recursos = getClass().getClassLoader().resources(caminho).toList();
        assertTrue(recursos.isEmpty(), recursos.toString());
    }

    @ParameterizedTest
    @ValueSource(strings = {
        "/fixtures/mapeamento-p3-legado.json",
        "/fixtures/mapeamento-demo-sintetico.json",
        "/mapeamento-mvp-sintetico.json"
    })
    void aceitaMapeamentosSinteticosDoP3DaDemoEDoMvp(String caminho) throws IOException {
        try (var arquivo = getClass().getResourceAsStream(caminho)) {
            assertNotNull(arquivo, "Mapeamento sintético ausente: " + caminho);
            var json = new String(arquivo.readAllBytes(), StandardCharsets.UTF_8);
            var erros = validator.validar(parser.parse(json));
            assertTrue(erros.isEmpty(), erros.toString());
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
        "formatar_data(uuuuMMdd[ HHmmss], dd/MM/uuuu[ HH:mm:ssXXX], UTC)",
        "formatar_data(uuuu-LL-dd, dd/MM/uuuu)",
        "formatar_data(uuuu-DDD, dd/MM/uuuu)",
        "formatar_data(YYYY-'W'ww-e, uuuu-MM-dd)",
        "formatar_data(YYYY-'W'ww-E, uuuu-MM-dd)",
        "formatar_data(uuuu-MM-dd hh:mm B, uuuu-MM-dd HH:mm)",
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
        "formatar_data(uuuuMMdd, dd/MM/uuuu, zonaDestino=UTC)",
        "formatar_data(uuuu-dd, dd/MM/uuuu)",
        "formatar_data(YYYY-MM-dd, uuuu-MM-dd)",
        "formatar_data(uuuu-MM-EEE, uuuu-MM-dd)",
        "formatar_data([uuuu]-MM-dd, dd/MM/uuuu)",
        "formatar_data(uuuu-[MM]-dd, dd/MM/uuuu)",
        "formatar_data(uuuu-MM-[dd], dd/MM/uuuu)",
        "formatar_data([yyyy G]-MM-dd, dd/MM/uuuu)",
        "formatar_data(uuuu-MM-dd B, uuuu-MM-dd HH:mm)",
        "formatar_data(uuuu-MM-dd, uuuu-MM-dd B)",
        "formatar_data(uuuu-MM-dd hh:mm[ B], uuuu-MM-dd HH:mm)"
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
              {"caminhoOrigem":"$.status","caminhoDestino":"d","tipoConversao":"EXPRESSAO","parametroConversao":"(","obrigatorio":true},
              {"caminhoOrigem":"$.valueString","caminhoDestino":"e","tipoConversao":"EXPRESSAO","parametroConversao":"$substring(","obrigatorio":false}]}]}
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
              {"caminhoOrigem":"$.a","caminhoDestino":"status","tipoConversao":"DIRETA","parametroConversao":null,"obrigatorio":true,"condicaoObrigatoriedade":"("},
              {"caminhoOrigem":"$.b","caminhoDestino":"interpretation[0].text","tipoConversao":"DIRETA","parametroConversao":null,"obrigatorio":true,"condicaoObrigatoriedade":"   "},
              {"caminhoOrigem":"$.c","caminhoDestino":"note[0].text","tipoConversao":"DIRETA","parametroConversao":null,"obrigatorio":false,"condicaoObrigatoriedade":"("}]}]}
            """;
        var erros = validator.validar(parser.parse(json));
        assertEquals(3, erros.size(), erros.toString());
        assertTrue(erros.stream().anyMatch(e -> e.caminho().equals("mapeamentos[0].toFHIR[2].condicaoObrigatoriedade")));
        assertTrue(erros.stream().anyMatch(e -> e.caminho().equals("mapeamentos[0].toFHIR[3].condicaoObrigatoriedade")));
        assertTrue(erros.stream().anyMatch(e -> e.caminho().equals("mapeamentos[0].toFHIR[4].condicaoObrigatoriedade")));
    }

    @Test
    void rejeitaEquivalenciaComChaveOuValorNuloOuEmBrancoNoJson() {
        var json = """
            {
              "dominios": [
                { "nome": "sexo", "equivalencia": { "M": null, "F": "   ", "": "other", "  ": "unknown" } }
              ],
              "mapeamentos": [
                { "recurso": "Patient", "toFHIR": [
                  { "caminhoOrigem": "$.sexo", "caminhoDestino": "gender", "tipoConversao": "DOMINIO", "parametroConversao": "sexo", "obrigatorio": true }
                ] }
              ]
            }
            """;
        var erros = validator.validar(parser.parse(json));
        assertEquals(4, erros.size(), erros.toString());
        assertTrue(erros.stream().anyMatch(e -> e.caminho().equals("dominios[0].equivalencia.M")));
        assertTrue(erros.stream().anyMatch(e -> e.caminho().equals("dominios[0].equivalencia.F")));
        assertEquals(2, erros.stream().filter(e -> e.caminho().equals("dominios[0].equivalencia")).count());
    }

    @Test
    void rejeitaEquivalenciaComChaveNulaSemLancarNullPointerException() {
        Map<String, String> equivalencia = new HashMap<>();
        equivalencia.put(null, "male");
        equivalencia.put("F", null);
        var dominio = assertDoesNotThrow(() -> new DominioValores("sexo", equivalencia));
        var regra = new RegraCampo("$.sexo", "gender", TipoConversao.DOMINIO, "sexo", true, null);
        var config = new MapeamentoConfig(
                List.of(new Mapeamento("Patient", List.of(), List.of(regra))),
                List.of(dominio));

        var erros = validator.validar(config);
        assertEquals(2, erros.size(), erros.toString());
        assertTrue(erros.stream().anyMatch(e -> e.caminho().equals("dominios[0].equivalencia")));
        assertTrue(erros.stream().anyMatch(e -> e.caminho().equals("dominios[0].equivalencia.F")));
    }

    @Test
    void aceitaEExecutaOsTresExemplosJsonCompletosDoGuiaDoMapeamento() {
        var json = JsonMapper.builder().build();
        var motor = new MotorConversao();

        var configTransformacao = parser.parse("""
            {
              "mapeamentos": [{
                "recurso": "Patient",
                "toLegado": [],
                "toFHIR": [
                  { "caminhoDestino": "resourceType", "tipoConversao": "CONSTANTE", "parametroConversao": "Patient", "obrigatorio": true },
                  { "caminhoDestino": "identifier[0].system", "tipoConversao": "CONSTANTE", "parametroConversao": "http://rnds.saude.gov.br/fhir/r4/NamingSystem/cpf", "obrigatorio": true },
                  { "caminhoOrigem": "$.paciente.cpf", "caminhoDestino": "identifier[0].value", "tipoConversao": "TRANSFORMACAO", "parametroConversao": "apenas_numeros", "obrigatorio": true },
                  { "caminhoOrigem": "$.paciente.nome", "caminhoDestino": "name[0].text", "tipoConversao": "DIRETA", "parametroConversao": null, "obrigatorio": true },
                  { "caminhoOrigem": "$.paciente.dataNascimento", "caminhoDestino": "birthDate", "tipoConversao": "TRANSFORMACAO", "parametroConversao": "formatar_data(dd/MM/uuuu, uuuu-MM-dd)", "obrigatorio": false }
                ]
              }],
              "dominios": []
            }
            """);
        assertTrue(validator.validar(configTransformacao).isEmpty());
        var saidaPatient = motor.converter(
                json.readTree("{\"paciente\":{\"cpf\":\"123.456.789-01\",\"nome\":\"Ana Souza\",\"dataNascimento\":\"15/01/1990\"}}"),
                "Patient", SentidoConversao.TO_FHIR, configTransformacao);
        assertEquals("12345678901", saidaPatient.at("/identifier/0/value").asString());
        assertEquals("1990-01-15", saidaPatient.path("birthDate").asString());

        var configExpressao = parser.parse("""
            {
              "mapeamentos": [{
                "recurso": "Patient",
                "toLegado": [
                  {
                    "caminhoOrigem": "$.identifier",
                    "caminhoDestino": "paciente.cpf",
                    "tipoConversao": "EXPRESSAO",
                    "parametroConversao": "$valor[system = 'http://rnds.saude.gov.br/fhir/r4/NamingSystem/cpf'][0].value",
                    "obrigatorio": true
                  },
                  {
                    "caminhoOrigem": "$.name[0].given[0]",
                    "caminhoDestino": "paciente.nomeCompleto",
                    "tipoConversao": "EXPRESSAO",
                    "parametroConversao": "$valor & ' ' & $raiz.name[0].family",
                    "obrigatorio": true
                  }
                ],
                "toFHIR": []
              }],
              "dominios": []
            }
            """);
        assertTrue(validator.validar(configExpressao).isEmpty());
        var saidaPacienteLegado = motor.converter(
                json.readTree("""
                    {
                      "resourceType": "Patient",
                      "identifier": [
                        { "system": "https://hospital.example/prontuario", "value": "PRT-9081" },
                        { "system": "http://rnds.saude.gov.br/fhir/r4/NamingSystem/cpf", "value": "12345678901" }
                      ],
                      "name": [{ "given": ["Ana"], "family": "Souza" }]
                    }
                    """),
                "Patient", SentidoConversao.TO_LEGADO, configExpressao);
        assertEquals("12345678901", saidaPacienteLegado.at("/paciente/cpf").asString());
        assertEquals("Ana Souza", saidaPacienteLegado.at("/paciente/nomeCompleto").asString());

        var configExemplosDidaticosObservation = parser.parse("""
            {
              "mapeamentos": [{
                "recurso": "Observation",
                "toLegado": [
                  {
                    "caminhoOrigem": "$.valueQuantity.value",
                    "caminhoDestino": "laudo.resultadoFormatado",
                    "tipoConversao": "EXPRESSAO",
                    "parametroConversao": "$string($valor) & ' ' & $raiz.valueQuantity.unit",
                    "obrigatorio": true
                  },
                  {
                    "caminhoOrigem": "$.valueQuantity.value",
                    "caminhoDestino": "resultado",
                    "tipoConversao": "EXPRESSAO",
                    "parametroConversao": "($exists($valor) and $valor != null) ? $replace($string($valor), '.', ',') : null",
                    "obrigatorio": false
                  }
                ],
                "toFHIR": []
              }],
              "dominios": []
            }
            """);
        assertTrue(validator.validar(configExemplosDidaticosObservation).isEmpty());
        var saidaObsLegado = motor.converter(
                json.readTree("{\"resourceType\":\"Observation\",\"status\":\"final\",\"valueQuantity\":{\"value\":92.4,\"unit\":\"mg/dL\"}}"),
                "Observation", SentidoConversao.TO_LEGADO, configExemplosDidaticosObservation);
        assertEquals("92.4 mg/dL", saidaObsLegado.at("/laudo/resultadoFormatado").asString());
        assertEquals("92,4", saidaObsLegado.path("resultado").asString());

        var configCondicao = parser.parse("""
            {
              "mapeamentos": [{
                "recurso": "Observation",
                "toLegado": [],
                "toFHIR": [
                  { "caminhoDestino": "resourceType", "tipoConversao": "CONSTANTE", "parametroConversao": "Observation", "obrigatorio": true },
                  { "caminhoDestino": "code.coding[0].system", "tipoConversao": "CONSTANTE", "parametroConversao": "http://loinc.org", "obrigatorio": true },
                  { "caminhoOrigem": "$.codigoExame", "caminhoDestino": "code.coding[0].code", "tipoConversao": "DOMINIO", "parametroConversao": "codigos_exames", "obrigatorio": true },
                  { "caminhoOrigem": "$.situacao", "caminhoDestino": "status", "tipoConversao": "DOMINIO", "parametroConversao": "status_resultado", "obrigatorio": true },
                  { "caminhoOrigem": "$.resultado", "caminhoDestino": "valueQuantity.value", "tipoConversao": "TRANSFORMACAO", "parametroConversao": "para_decimal", "obrigatorio": true, "condicaoObrigatoriedade": "situacao = 'LIBERADO'" }
                ]
              }],
              "dominios": [
                { "nome": "codigos_exames", "equivalencia": { "LAB-042": "2345-7" } },
                { "nome": "status_resultado", "equivalencia": { "LIBERADO": "final", "PARCIAL": "preliminary" } }
              ]
            }
            """);
        assertTrue(validator.validar(configCondicao).isEmpty());
        var saidaLiberada = motor.converter(
                json.readTree("{\"codigoExame\":\"LAB-042\",\"situacao\":\"LIBERADO\",\"resultado\":\"92,4\"}"),
                "Observation", SentidoConversao.TO_FHIR, configCondicao);
        assertEquals(new BigDecimal("92.4"), saidaLiberada.at("/valueQuantity/value").decimalValue());
        var saidaParcial = motor.converter(
                json.readTree("{\"codigoExame\":\"LAB-042\",\"situacao\":\"PARCIAL\"}"),
                "Observation", SentidoConversao.TO_FHIR, configCondicao);
        assertFalse(saidaParcial.has("valueQuantity"));
    }
}
