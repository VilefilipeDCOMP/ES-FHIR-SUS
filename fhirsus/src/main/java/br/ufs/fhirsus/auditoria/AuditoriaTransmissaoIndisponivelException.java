package br.ufs.fhirsus.auditoria;

public final class AuditoriaTransmissaoIndisponivelException extends RuntimeException {

    public enum Momento {
        INICIO,
        DESFECHO
    }

    private final Momento momento;

    AuditoriaTransmissaoIndisponivelException(Momento momento) {
        this.momento = momento;
    }

    public Momento momento() {
        return momento;
    }
}
