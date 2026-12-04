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
        VALIDACAO_SAIDA,
        AUDITORIA_FINAL
    }

    private final UUID id = UUID.randomUUID();
    private final Instant ocorridoEm = Instant.now();
    private final Consumer<TentativaTransmissao> registrarInicio;
    private final Consumer<TentativaTransmissao> registrarDesfecho;
    private Etapa etapa = Etapa.VALIDACAO_ENTRADA;
    private Integer versaoConfiguracao;
    private boolean inicioGravado;

    public TentativaTransmissao(Consumer<TentativaTransmissao> registrarInicio,
                               Consumer<TentativaTransmissao> registrarDesfecho) {
        this.registrarInicio = registrarInicio;
        this.registrarDesfecho = registrarDesfecho;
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
        inicioGravado = true;
        marcarEtapa(Etapa.LABORATORIO);
    }

    public void concluirSucesso() {
        marcarEtapa(Etapa.AUDITORIA_FINAL);
        registrarDesfecho.accept(this);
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

    boolean inicioGravado() {
        return inicioGravado;
    }
}
