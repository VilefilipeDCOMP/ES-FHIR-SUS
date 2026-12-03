package br.ufs.fhirsus.map;

import java.math.BigDecimal;
import java.time.DateTimeException;
import java.time.format.DateTimeParseException;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.function.UnaryOperator;
import java.util.regex.Pattern;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.DecimalNode;
import tools.jackson.databind.node.StringNode;

public final class CatalogoTransformacoes {

    private static final Pattern DECIMAL = Pattern.compile("[+-]?[0-9]+(?:[.,][0-9]+)?");
    private static final Pattern SEM_DIGITOS = Pattern.compile("[^0-9]");
    private static final int LIMITE_CACHE_FORMATADORES = 128;
    private static final Map<String, UnaryOperator<JsonNode>> FUNCOES = Map.of(
            "apenas_numeros", valor -> StringNode.valueOf(SEM_DIGITOS.matcher(texto(valor)).replaceAll("")),
            "para_decimal", CatalogoTransformacoes::paraDecimal);
    private static final Map<String, UnaryOperator<JsonNode>> CACHE_FORMATADORES = Collections.synchronizedMap(
            new LinkedHashMap<>(LIMITE_CACHE_FORMATADORES, 0.75f, true) {
                @Override
                protected boolean removeEldestEntry(Map.Entry<String, UnaryOperator<JsonNode>> eldest) {
                    return size() > LIMITE_CACHE_FORMATADORES;
                }
            });

    private CatalogoTransformacoes() {}

    public static boolean aceita(String nome) {
        try {
            resolver(nome);
            return true;
        } catch (IllegalArgumentException e) {
            return false;
        }
    }

    static UnaryOperator<JsonNode> resolver(String parametro) {
        if (parametro == null) {
            throw new IllegalArgumentException("Informe a transformação em parametroConversao.");
        }
        var funcao = FUNCOES.get(parametro.strip());
        if (funcao != null) {
            return funcao;
        }

        String nome = parametro.strip();
        var emCache = CACHE_FORMATADORES.get(nome);
        if (emCache != null) {
            return emCache;
        }

        var formatador = FormatacaoTemporal.compilar(nome);
        UnaryOperator<JsonNode> transformacao = valor -> {
            try {
                return StringNode.valueOf(formatador.apply(texto(valor)));
            } catch (DateTimeParseException e) {
                throw new IllegalArgumentException("Valor incompatível com o formato de origem.", e);
            } catch (DateTimeException e) {
                throw new IllegalArgumentException(e.getMessage(), e);
            }
        };
        var existente = CACHE_FORMATADORES.putIfAbsent(nome, transformacao);
        return existente != null ? existente : transformacao;
    }

    private static String texto(JsonNode valor) {
        if (!valor.isString()) {
            throw new IllegalArgumentException("A transformação exige um valor textual.");
        }
        return valor.asString();
    }

    private static JsonNode paraDecimal(JsonNode valor) {
        if (valor.isNumber()) {
            return valor;
        }
        String numero = texto(valor).strip();
        if (!DECIMAL.matcher(numero).matches()) {
            throw new IllegalArgumentException("Informe um decimal sem separador de milhares.");
        }
        return DecimalNode.valueOf(new BigDecimal(numero.replace(',', '.')));
    }
}
