package br.ufs.fhirsus.seguranca;

final class GestaoUsuariosException extends RuntimeException {

    enum Motivo {
        DADOS_INVALIDOS,
        LOGIN_EM_USO,
        USUARIO_INEXISTENTE,
        ACESSO_NEGADO
    }

    private final Motivo motivo;
    private final String campo;

    GestaoUsuariosException(Motivo motivo, String mensagem, String campo) {
        super(mensagem);
        this.motivo = motivo;
        this.campo = campo;
    }

    Motivo motivo() {
        return motivo;
    }

    String campo() {
        return campo;
    }
}
