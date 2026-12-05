package br.ufs.fhirsus.exception;

public final class ConfiguracaoConversaoIndisponivelException extends RuntimeException {
    public enum Motivo {
        SEM_CONFIG_ATIVA,
        BANCO_INDISPONIVEL,
        CONFIG_ATIVA_INVALIDA
    }

    private final Motivo motivo;

    private ConfiguracaoConversaoIndisponivelException(Motivo motivo, String mensagem, Throwable causa) {
        super(mensagem, causa);
        this.motivo = motivo;
    }

    public static ConfiguracaoConversaoIndisponivelException semConfiguracaoAtiva() {
        return new ConfiguracaoConversaoIndisponivelException(
                Motivo.SEM_CONFIG_ATIVA, "Nenhuma configuração de conversão está ativa.", null);
    }

    public static ConfiguracaoConversaoIndisponivelException bancoIndisponivel(Throwable causa) {
        return new ConfiguracaoConversaoIndisponivelException(
                Motivo.BANCO_INDISPONIVEL, "Banco de configurações indisponível.", causa);
    }

    public static ConfiguracaoConversaoIndisponivelException configuracaoAtivaInvalida(Throwable causa) {
        return new ConfiguracaoConversaoIndisponivelException(
                Motivo.CONFIG_ATIVA_INVALIDA, "A configuração de conversão ativa não pôde ser interpretada.", causa);
    }

    public Motivo getMotivo() {
        return motivo;
    }
}
