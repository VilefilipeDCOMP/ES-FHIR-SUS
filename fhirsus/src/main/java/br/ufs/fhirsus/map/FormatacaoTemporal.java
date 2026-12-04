package br.ufs.fhirsus.map;

import java.time.DateTimeException;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeFormatterBuilder;
import java.time.format.ResolverStyle;
import java.time.temporal.ChronoField;
import java.time.temporal.TemporalAccessor;
import java.time.temporal.TemporalQueries;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.function.UnaryOperator;
import java.util.regex.Pattern;

final class FormatacaoTemporal {
    private static final String FHIR_DATE_TIME = "FHIR_DATE_TIME";
    private static final int LIMITE_OFFSET_FHIR_SEGUNDOS = 14 * 60 * 60;
    private static final DateTimeFormatter LER_DATA_HORA_FHIR = formatoDataHoraFhir(1);
    private static final DateTimeFormatter FORMATAR_DATA_HORA_FHIR = formatoDataHoraFhir(0);
    private static final PadraoAnalisado PADRAO_FHIR = new PadraoAnalisado(true, true, true, true, true);
    private static final Pattern CHAMADA = Pattern.compile("formatar_data\\((.*)\\)");
    private static final Pattern ARGUMENTO = Pattern.compile("\\s*(?:\"((?:[^\"]|\"\")*)\"|([^\",()]+?))\\s*(,|$)");

    private FormatacaoTemporal() {}

    static UnaryOperator<String> compilar(String chamada) {
        var partes = CHAMADA.matcher(chamada);
        if (!partes.matches()) {
            throw new IllegalArgumentException("Informe uma transformação do catálogo ou uma chamada formatar_data(...).");
        }

        List<String> argumentos = lerArgumentos(partes.group(1));
        if (argumentos.size() < 2 || argumentos.size() > 4) {
            throw new IllegalArgumentException("Informe os formatos de origem e destino e os fusos opcionais.");
        }

        String formatoOrigem = argumentos.get(0);
        String formatoDestino = argumentos.get(1);
        boolean origemFhir = FHIR_DATE_TIME.equals(formatoOrigem);
        boolean destinoFhir = FHIR_DATE_TIME.equals(formatoDestino);
        FormatadorCompilado origemCompilado = origemFhir
                ? new FormatadorCompilado(LER_DATA_HORA_FHIR, PADRAO_FHIR)
                : criarFormatador(formatoOrigem, true);
        FormatadorCompilado destinoCompilado = destinoFhir
                ? new FormatadorCompilado(FORMATAR_DATA_HORA_FHIR, PADRAO_FHIR)
                : criarFormatador(formatoDestino, false);
        Fusos zonas = lerFusos(argumentos.subList(2, argumentos.size()));

        validarCompatibilidade(origemCompilado.padrao(), destinoCompilado.padrao(), destinoFhir, zonas);

        DateTimeFormatter origem = origemCompilado.formatador();
        DateTimeFormatter destino = destinoCompilado.formatador();

        return valor -> {
            TemporalAccessor lido = origem.parse(valor);
            if (lido.query(TemporalQueries.localTime()) == null) {
                if (destinoFhir) {
                    throw new DateTimeException("O destino FHIR_DATE_TIME exige data e hora completas.");
                }
                return destino.format(LocalDate.from(lido));
            }

            TemporalAccessor dataHora = resolverDataHora(lido, zonas.origem());
            if (origemFhir) {
                verificarDataHoraFhir(dataHora);
            }
            if (zonas.destino() != null) {
                dataHora = ZonedDateTime.ofInstant(OffsetDateTime.from(dataHora).toInstant(), zonas.destino());
            }
            if (destinoFhir) {
                verificarDataHoraFhir(dataHora);
            }
            return destino.format(dataHora);
        };
    }

    private static List<String> lerArgumentos(String texto) {
        List<String> argumentos = new ArrayList<>();
        var argumento = ARGUMENTO.matcher(texto);
        int inicio = 0;
        do {
            if (!argumento.region(inicio, texto.length()).lookingAt()) {
                throw new IllegalArgumentException("Argumentos inválidos na chamada de formatação.");
            }
            String valor = argumento.group(1) == null
                    ? argumento.group(2).strip()
                    : argumento.group(1).replace("\"\"", "\"");
            if (valor.isBlank()) {
                throw new IllegalArgumentException("Os argumentos da formatação não podem estar vazios.");
            }
            argumentos.add(valor);
            inicio = argumento.end();
        } while (",".equals(argumento.group(3)));
        return argumentos;
    }

    private static FormatadorCompilado criarFormatador(String formato, boolean ehOrigem) {
        DateTimeFormatter formatador = DateTimeFormatter.ofPattern(formato, Locale.ROOT)
                .withResolverStyle(ResolverStyle.STRICT);
        return new FormatadorCompilado(formatador, analisarPadrao(formato, ehOrigem));
    }

    private static PadraoAnalisado analisarPadrao(String formato, boolean validarHoraEstrita) {
        boolean emAspas = false;
        int profundidadeOpcional = 0;
        List<int[]> niveis = new ArrayList<>();
        niveis.add(new int[4]); // [temY, temG, temHora12, temPeriodoDia]

        boolean temAnoProleptico = false;
        boolean temAnoDaEra = false;
        boolean temEra = false;
        boolean temMes = false;
        boolean temDiaDoMes = false;
        boolean temDiaDoAno = false;
        boolean temAnoSemana = false;
        boolean temSemanaDoAno = false;
        boolean temDiaDaSemana = false;
        boolean podeTerHora = false;
        boolean exigeHora = false;
        boolean podeTerFuso = false;
        boolean exigeFuso = false;

        for (int i = 0; i < formato.length(); i++) {
            char c = formato.charAt(i);
            if (c == '\'') {
                if (i + 1 < formato.length() && formato.charAt(i + 1) == '\'') {
                    i++;
                } else {
                    emAspas = !emAspas;
                }
                continue;
            }
            if (emAspas) {
                continue;
            }
            if (c == '[') {
                profundidadeOpcional++;
                niveis.add(new int[4]);
                continue;
            }
            if (c == ']') {
                profundidadeOpcional--;
                int[] fechado = niveis.remove(niveis.size() - 1);
                int[] pai = niveis.get(niveis.size() - 1);
                if (fechado[0] != 0 && fechado[1] == 0) {
                    pai[0] = 1;
                }
                if (fechado[2] != 0 && fechado[3] == 0) {
                    pai[2] = 1;
                }
                continue;
            }

            boolean obrigatorio = profundidadeOpcional == 0;
            int[] atual = niveis.get(niveis.size() - 1);
            if (c == 'y') {
                atual[0] = 1;
                if (obrigatorio) {
                    temAnoDaEra = true;
                }
            } else if (c == 'G') {
                atual[1] = 1;
                if (obrigatorio) {
                    temEra = true;
                }
            } else if (c == 'u') {
                if (obrigatorio) {
                    temAnoProleptico = true;
                }
            } else if (c == 'M' || c == 'L') {
                if (obrigatorio) {
                    temMes = true;
                }
            } else if (c == 'd') {
                if (obrigatorio) {
                    temDiaDoMes = true;
                }
            } else if (c == 'D') {
                if (obrigatorio) {
                    temDiaDoAno = true;
                }
            } else if (c == 'Y') {
                if (obrigatorio) {
                    temAnoSemana = true;
                }
            } else if (c == 'w') {
                if (obrigatorio) {
                    temSemanaDoAno = true;
                }
            } else if (c == 'E' || c == 'e' || c == 'c') {
                if (obrigatorio) {
                    temDiaDaSemana = true;
                }
            } else if (c == 'h' || c == 'K') {
                atual[2] = 1;
                podeTerHora = true;
                if (obrigatorio) {
                    exigeHora = true;
                }
            } else if (ehMarcadorPeriodoDia(c)) {
                atual[3] = 1;
                if (obrigatorio) {
                    exigeHora = true;
                }
            } else if (ehLetraResolucaoHora(c)) {
                podeTerHora = true;
                if (obrigatorio) {
                    exigeHora = true;
                }
            } else if (ehLetraComplementoHora(c)) {
                if (obrigatorio) {
                    exigeHora = true;
                }
            } else if (ehLetraDeFuso(c)) {
                podeTerFuso = true;
                if (obrigatorio) {
                    exigeFuso = true;
                }
            }
        }

        int[] raiz = niveis.get(0);
        if (raiz[0] != 0 && raiz[1] == 0) {
            throw new IllegalArgumentException(
                    "Padrão incompatível com modo estrito: use 'uuuu' para ano ou inclua a era 'G'.");
        }
        if (validarHoraEstrita && raiz[2] != 0 && raiz[3] == 0) {
            throw new IllegalArgumentException(
                    "Padrão de origem incompatível com modo estrito: use 'HH' ou inclua o marcador 'a' ou 'B' (AM/PM).");
        }

        boolean temAnoCalendario = temAnoProleptico || (temAnoDaEra && temEra);
        boolean temDataCompleta = (temAnoCalendario && ((temMes && temDiaDoMes) || temDiaDoAno))
                || (temAnoSemana && temSemanaDoAno && temDiaDaSemana);
        return new PadraoAnalisado(temDataCompleta, podeTerHora, exigeHora, podeTerFuso, exigeFuso);
    }

    // Em Locale.ROOT + STRICT, 'B' (como 'a') desambigua 'h'/'K' e exige hora na formatação, mas não resolve LocalTime sozinho.
    private static boolean ehMarcadorPeriodoDia(char c) {
        return c == 'a' || c == 'B';
    }

    private static boolean ehLetraResolucaoHora(char c) {
        return c == 'H' || c == 'k' || c == 'A' || c == 'N';
    }

    private static boolean ehLetraComplementoHora(char c) {
        return c == 'm' || c == 's' || c == 'S' || c == 'n';
    }

    private static boolean ehLetraDeFuso(char c) {
        return c == 'V' || c == 'z' || c == 'v' || c == 'O' || c == 'X' || c == 'x' || c == 'Z';
    }

    private static void validarCompatibilidade(
            PadraoAnalisado origem, PadraoAnalisado destino, boolean destinoFhir, Fusos zonas) {
        if (!origem.temDataCompleta()) {
            throw new IllegalArgumentException(
                    "O formato de origem deve conter campos obrigatórios capazes de resolver uma data completa.");
        }
        if (destinoFhir && !origem.podeTerHora()) {
            throw new IllegalArgumentException("O destino FHIR_DATE_TIME exige formato de origem com data e hora.");
        }
        if ((zonas.origem() != null || zonas.destino() != null) && !origem.podeTerHora()) {
            throw new IllegalArgumentException("Fusos de origem ou destino exigem formato de origem com hora.");
        }
        if (!origem.podeTerHora() && (destino.exigeHora() || destino.exigeFuso())) {
            throw new IllegalArgumentException("O formato de destino exige hora ou fuso ausentes na origem.");
        }
        if ((destinoFhir || zonas.destino() != null || destino.exigeFuso())
                && !origem.podeTerFuso() && zonas.origem() == null) {
            throw new IllegalArgumentException("Informe zonaOrigem ou inclua fuso/offset no formato de origem.");
        }
    }

    private static DateTimeFormatter formatoDataHoraFhir(int minimoDigitosFracao) {
        return new DateTimeFormatterBuilder()
                .append(DateTimeFormatter.ISO_LOCAL_DATE)
                .appendLiteral('T')
                .appendPattern("HH:mm:ss")
                .optionalStart()
                .appendFraction(ChronoField.NANO_OF_SECOND, minimoDigitosFracao, 9, true)
                .optionalEnd()
                .appendOffset("+HH:MM", "Z")
                .toFormatter(Locale.ROOT)
                .withResolverStyle(ResolverStyle.STRICT);
    }

    private static Fusos lerFusos(List<String> argumentos) {
        ZoneId origem = null;
        ZoneId destino = null;
        for (int i = 0; i < argumentos.size(); i++) {
            String argumento = argumentos.get(i);
            if (argumento.startsWith("zonaDestino=") && destino == null) {
                destino = lerZona(argumento.substring("zonaDestino=".length()));
            } else if (argumento.startsWith("zonaOrigem=") && origem == null) {
                origem = lerZona(argumento.substring("zonaOrigem=".length()));
            } else if (i == 0 && !argumento.contains("=")) {
                origem = lerZona(argumento);
            } else {
                throw new IllegalArgumentException("Informe zonaOrigem e zonaDestino no máximo uma vez.");
            }
        }
        return new Fusos(origem, destino);
    }

    private static ZoneId lerZona(String nome) {
        try {
            return ZoneId.of(nome.strip());
        } catch (DateTimeException e) {
            throw new IllegalArgumentException("Fuso inválido: " + nome, e);
        }
    }

    private static TemporalAccessor resolverDataHora(TemporalAccessor lido, ZoneId zonaOrigem) {
        LocalDateTime dataHora = LocalDateTime.from(lido);
        var offset = lido.query(TemporalQueries.offset());
        ZoneId zonaLida = lido.query(TemporalQueries.zoneId());
        if (offset != null) {
            return zonaLida == null ? dataHora.atOffset(offset) : ZonedDateTime.ofStrict(dataHora, offset, zonaLida);
        }

        ZoneId zona = zonaLida == null ? zonaOrigem : zonaLida;
        if (zona == null) {
            return dataHora;
        }

        var offsets = zona.getRules().getValidOffsets(dataHora);
        if (offsets.size() != 1) {
            throw new DateTimeException("Horário local ambíguo ou inexistente no fuso " + zona + ".");
        }
        return ZonedDateTime.ofStrict(dataHora, offsets.get(0), zona);
    }

    private static void verificarDataHoraFhir(TemporalAccessor dataHora) {
        var valor = OffsetDateTime.from(dataHora);
        int segundosOffset = valor.getOffset().getTotalSeconds();
        if (valor.getYear() < 1 || valor.getYear() > 9999
                || segundosOffset % 60 != 0 || Math.abs(segundosOffset) > LIMITE_OFFSET_FHIR_SEGUNDOS) {
            throw new DateTimeException("Ano ou offset fora do formato FHIR dateTime.");
        }
    }

    private record Fusos(ZoneId origem, ZoneId destino) {}

    private record PadraoAnalisado(
            boolean temDataCompleta, boolean podeTerHora, boolean exigeHora, boolean podeTerFuso, boolean exigeFuso) {}

    private record FormatadorCompilado(DateTimeFormatter formatador, PadraoAnalisado padrao) {}
}
