package br.ufs.fhirsus.config.domain;

import java.util.List;

public class RequisicaoTesteInvalidaException extends RuntimeException {

    private final List<ErroValidacao> erros;

    public RequisicaoTesteInvalidaException(List<ErroValidacao> erros) {
        super("Requisição de teste inválida (" + erros.size() + " erro(s))");
        this.erros = List.copyOf(erros);
    }

    public List<ErroValidacao> getErros() {
        return erros;
    }
}
