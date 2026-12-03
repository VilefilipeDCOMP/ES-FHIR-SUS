package br.ufs.fhirsus.config.web;

import br.ufs.fhirsus.config.domain.ConfigInvalidaException;
import br.ufs.fhirsus.config.domain.ConfigSintaxeException;
import br.ufs.fhirsus.config.domain.RequisicaoTesteInvalidaException;
import br.ufs.fhirsus.map.FalhaConversao;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.context.request.WebRequest;
import org.springframework.web.servlet.mvc.method.annotation.ResponseEntityExceptionHandler;
import lombok.extern.slf4j.Slf4j;

@Slf4j
@Order(Ordered.HIGHEST_PRECEDENCE)
@RestControllerAdvice(assignableTypes = ConfigController.class)
public class ApiExceptionHandler extends ResponseEntityExceptionHandler {

    @Override
    protected ResponseEntity<Object> handleHttpMessageNotReadable(
            HttpMessageNotReadableException ex,
            HttpHeaders headers,
            HttpStatusCode status,
            WebRequest request) {
        return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                .body(Map.of("erro", "CONFIG_SINTAXE", "mensagem", "Conteúdo vazio ou ilegível"));
    }

    @ExceptionHandler(ConfigSintaxeException.class)
    public ResponseEntity<Map<String, Object>> sintaxe(ConfigSintaxeException e) {
        return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                .body(Map.of("erro", "CONFIG_SINTAXE", "mensagem", e.getMessage()));
    }

    @ExceptionHandler(RequisicaoTesteInvalidaException.class)
    public ResponseEntity<Map<String, Object>> requisicaoInvalida(RequisicaoTesteInvalidaException e) {
        List<Map<String, String>> detalhes = e.getErros().stream()
                .map(x -> Map.of("caminho", x.caminho(), "mensagem", x.mensagem())).toList();
        return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                .body(Map.of("erro", "REQUISICAO_INVALIDA", "mensagem", e.getMessage(), "detalhes", detalhes));
    }

    @ExceptionHandler(ConfigInvalidaException.class)
    public ResponseEntity<Map<String, Object>> invalida(ConfigInvalidaException e) {
        List<Map<String, String>> detalhes = e.getErros().stream()
                .map(x -> Map.of("caminho", x.caminho(), "mensagem", x.mensagem())).toList();
        return ResponseEntity.status(HttpStatus.UNPROCESSABLE_ENTITY)
                .body(Map.of("erro", "CONFIG_INVALIDA", "mensagem", e.getMessage(), "detalhes", detalhes));
    }

    @ExceptionHandler(FalhaConversao.class)
    public ResponseEntity<Map<String, Object>> falhaConversao(FalhaConversao e) {
        String caminho = e.getCaminho() != null && !e.getCaminho().isBlank()
                ? e.getCaminho()
                : e.getCodigo().name();
        String mensagemDetalhe = e.getCodigo().name() + ": " + e.getMessage();
        Map<String, Object> corpo = new LinkedHashMap<>();
        corpo.put("erro", "FALHA_CONVERSAO");
        corpo.put("codigo", e.getCodigo().name());
        if (e.getCaminho() != null && !e.getCaminho().isBlank()) {
            corpo.put("caminho", e.getCaminho());
        }
        corpo.put("mensagem", e.getMessage());
        corpo.put("detalhes", List.of(Map.of(
                "caminho", caminho,
                "codigo", e.getCodigo().name(),
                "mensagem", mensagemDetalhe)));
        return ResponseEntity.status(HttpStatus.UNPROCESSABLE_ENTITY).body(corpo);
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<Map<String, Object>> interno(Exception e) {
        log.error("Falha inesperada na configuração ({})", e.getClass().getSimpleName());
        return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                .body(Map.of("erro", "ERRO_INTERNO", "mensagem", "Operação não concluída; nada foi salvo"));
    }
}
