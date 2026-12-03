package br.ufs.fhirsus.auditoria;

import java.time.Instant;
import java.util.UUID;
import java.util.function.Consumer;

public final class TentativaTransmissao {

    public static final String ATRIBUTO = "tentativaTransmissao";

    public enum Etapa {
        VALIDACAO_ENTRADA,
        CONFIGURACAO,
        CONVERSAO_ENTRADA,
        AUDITORIA_INICIAL,
        LABORATORIO,
        CONVERSAO_SAIDA,
        VALIDACAO_SAIDA
    }

    private final UUID id = UUID.randomUUID();
    private final Instant ocorridoEm = Instant.now();
    private final Consumer<TentativaTransmissao> registrarInicio;
    private Etapa etapa = Etapa.VALIDACAO_ENTRADA;
    private Integer versaoConfiguracao;

    public TentativaTransmissao(Consumer<TentativaTransmissao> registrarInicio) {
        this.registrarInicio = registrarInicio;
    }

    public void marcarEtapa(Etapa etapa) {
        this.etapa = etapa;
    }

    public void usarVersao(Integer versao) {
        versaoConfiguracao = versao;
    }

    public void prepararDespacho() {
        marcarEtapa(Etapa.AUDITORIA_INICIAL);
        registrarInicio.accept(this);
        marcarEtapa(Etapa.LABORATORIO);
    }

    UUID id() {
        return id;
    }

    Instant ocorridoEm() {
        return ocorridoEm;
    }

    Etapa etapa() {
        return etapa;
    }

    Integer versaoConfiguracao() {
        return versaoConfiguracao;
    }
}
