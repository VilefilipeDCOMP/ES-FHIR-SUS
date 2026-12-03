package br.ufs.fhirsus.exception;

import br.ufs.fhirsus.dto.fhir.OperationOutcomeDto;
import br.ufs.fhirsus.map.FalhaConversao;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.HttpMediaTypeNotAcceptableException;
import org.springframework.web.HttpMediaTypeNotSupportedException;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.MissingRequestHeaderException;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.bind.ServletRequestBindingException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.servlet.NoHandlerFoundException;
import org.springframework.web.servlet.resource.NoResourceFoundException;

/**
 * Tratamento global de exceções para a API Gateway.
 * Converte falhas de validação, sintaxe, regras, protocolo HTTP e exceções
 * não mapeadas no formato FHIR OperationOutcome padronizado.
 */
@Order(Ordered.LOWEST_PRECEDENCE)
@RestControllerAdvice
public class GlobalExceptionHandler {

    private static final Logger log = LoggerFactory.getLogger(GlobalExceptionHandler.class);
    private static final MediaType FHIR_JSON = MediaType.parseMediaType("application/fhir+json");

    @ExceptionHandler(InvalidPayloadException.class)
    public ResponseEntity<OperationOutcomeDto> handleInvalidPayload(InvalidPayloadException ex) {
        OperationOutcomeDto outcome = OperationOutcomeDto.of(
                "error",
                "structure",
                ex.getMessage(),
                "payload");
        return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(outcome);
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    public ResponseEntity<OperationOutcomeDto> handleHttpMessageNotReadable(HttpMessageNotReadableException ex) {
        OperationOutcomeDto outcome = OperationOutcomeDto.of(
                "error",
                "structure",
                "JSON de requisição malformado ou sintaticamente inválido: " + ex.getMostSpecificCause().getMessage(),
                "request.body");
        return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(outcome);
    }

    @ExceptionHandler(HttpMediaTypeNotSupportedException.class)
    public ResponseEntity<OperationOutcomeDto> handleHttpMediaTypeNotSupported(HttpMediaTypeNotSupportedException ex) {
        return respostaErro(
                HttpStatus.UNSUPPORTED_MEDIA_TYPE,
                "not-supported",
                "Content-Type não suportado. Utilize 'application/json' ou 'application/fhir+json'.",
                null);
    }

    @ExceptionHandler(HttpMediaTypeNotAcceptableException.class)
    public ResponseEntity<OperationOutcomeDto> handleHttpMediaTypeNotAcceptable(HttpMediaTypeNotAcceptableException ex) {
        OperationOutcomeDto outcome = OperationOutcomeDto.of(
                "error",
                "not-supported",
                "Cabeçalho Accept não suportado. Utilize 'application/json' ou 'application/fhir+json'.",
                null);
        return ResponseEntity.status(HttpStatus.NOT_ACCEPTABLE)
                .contentType(FHIR_JSON)
                .body(outcome);
    }

    @ExceptionHandler(HttpRequestMethodNotSupportedException.class)
    public ResponseEntity<OperationOutcomeDto> handleHttpRequestMethodNotSupported(
            HttpRequestMethodNotSupportedException ex) {
        return respostaErro(
                HttpStatus.METHOD_NOT_ALLOWED,
                "not-supported",
                "Método HTTP não suportado para este endpoint.",
                null);
    }

    @ExceptionHandler(MissingRequestHeaderException.class)
    public ResponseEntity<OperationOutcomeDto> handleMissingRequestHeader(MissingRequestHeaderException ex) {
        return respostaErro(
                HttpStatus.BAD_REQUEST,
                "required",
                "Cabeçalho obrigatório ausente: " + ex.getHeaderName(),
                "request.header");
    }

    @ExceptionHandler(MissingServletRequestParameterException.class)
    public ResponseEntity<OperationOutcomeDto> handleMissingServletRequestParameter(
            MissingServletRequestParameterException ex) {
        return respostaErro(
                HttpStatus.BAD_REQUEST,
                "required",
                "Parâmetro de requisição obrigatório ausente: " + ex.getParameterName(),
                "request.parameter");
    }

    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    public ResponseEntity<OperationOutcomeDto> handleMethodArgumentTypeMismatch(
            MethodArgumentTypeMismatchException ex) {
        return respostaErro(
                HttpStatus.BAD_REQUEST,
                "invalid",
                "Valor inválido para o parâmetro ou cabeçalho '" + ex.getName() + "'.",
                "request");
    }

    @ExceptionHandler(ServletRequestBindingException.class)
    public ResponseEntity<OperationOutcomeDto> handleServletRequestBinding(ServletRequestBindingException ex) {
        return respostaErro(
                HttpStatus.BAD_REQUEST,
                "invalid",
                "Parâmetros ou cabeçalhos da requisição inválidos ou ausentes.",
                "request");
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<OperationOutcomeDto> handleMethodArgumentNotValid(MethodArgumentNotValidException ex) {
        return respostaErro(
                HttpStatus.BAD_REQUEST,
                "invalid",
                "Requisição inválida.",
                "request");
    }

    @ExceptionHandler({NoResourceFoundException.class, NoHandlerFoundException.class})
    public ResponseEntity<OperationOutcomeDto> handleNotFound(Exception ex) {
        return respostaErro(
                HttpStatus.NOT_FOUND,
                "not-found",
                "Recurso ou endpoint não encontrado.",
                null);
    }

    @ExceptionHandler(FhirValidationException.class)
    public ResponseEntity<OperationOutcomeDto> handleFhirValidation(FhirValidationException ex) {
        OperationOutcomeDto outcome = OperationOutcomeDto.of(
                "error",
                ex.getCodigoErro(),
                ex.getMessage(),
                ex.getCampo());
        HttpStatus status = ex instanceof FhirStructuralValidationException
                ? HttpStatus.BAD_REQUEST : HttpStatus.UNPROCESSABLE_ENTITY;
        return ResponseEntity.status(status).body(outcome);
    }

    @ExceptionHandler(FalhaConversao.class)
    public ResponseEntity<OperationOutcomeDto> handleFalhaConversaoMotorOficial(FalhaConversao ex) {
        FalhaConversao.Codigo codigo = ex.getCodigo();
        String tipo = codigo == null ? "processing" : switch (codigo) {
            case ENTRADA_INVALIDA -> "invalid";
            case CAMPO_OBRIGATORIO -> "required";
            case VALOR_INVALIDO -> "value";
            case CODIGO_SEM_EQUIVALENCIA, REGRA_NAO_SUPORTADA -> "not-supported";
            case CONFIGURACAO_INVALIDA, MAPEAMENTO_INEXISTENTE, CAMINHO_INVALIDO,
                    DOMINIO_INEXISTENTE, DESTINO_CONFLITANTE -> "processing";
        };
        String diagnostico = codigo == null ? ex.getMessage() : "[" + codigo.name() + "] " + ex.getMessage();
        if (ex.getCaminho() != null) {
            diagnostico += " Caminho no mapeamento: " + ex.getCaminho();
        }
        OperationOutcomeDto outcome = OperationOutcomeDto.of("error", tipo, diagnostico, null);
        return ResponseEntity.status(HttpStatus.UNPROCESSABLE_ENTITY).body(outcome);
    }

    @ExceptionHandler(ConfiguracaoConversaoIndisponivelException.class)
    public ResponseEntity<OperationOutcomeDto> handleConfiguracaoConversaoIndisponivel(
            ConfiguracaoConversaoIndisponivelException ex) {
        var motivo = ex.getMotivo();
        String tipo = switch (motivo) {
            case SEM_CONFIG_ATIVA -> "processing";
            case BANCO_INDISPONIVEL -> "transient";
        };
        OperationOutcomeDto outcome = OperationOutcomeDto.of(
                "error", tipo, "[" + motivo + "] " + ex.getMessage(), null);
        return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(outcome);
    }

    @ExceptionHandler(InvalidClinicalOutputException.class)
    public ResponseEntity<OperationOutcomeDto> handleInvalidClinicalOutput(InvalidClinicalOutputException ex) {
        OperationOutcomeDto outcome = OperationOutcomeDto.of("error", "exception", ex.getMessage(), ex.getCampo());
        return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body(outcome);
    }

    @ExceptionHandler(LabTimeoutException.class)
    public ResponseEntity<OperationOutcomeDto> handleLabTimeout(LabTimeoutException ex) {
        OperationOutcomeDto outcome = OperationOutcomeDto.of(
                "error",
                "timeout",
                ex.getMessage(),
                "lab.remote"
        );
        return ResponseEntity.status(HttpStatus.GATEWAY_TIMEOUT).body(outcome);
    }

    @ExceptionHandler(LabUnavailableException.class)
    public ResponseEntity<OperationOutcomeDto> handleLabUnavailable(LabUnavailableException ex) {
        OperationOutcomeDto outcome = OperationOutcomeDto.of(
                "error",
                "transient",
                ex.getMessage(),
                "lab.remote"
        );
        return ResponseEntity.status(HttpStatus.BAD_GATEWAY).body(outcome);
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<OperationOutcomeDto> handleUnexpectedException(Exception ex) {
        log.error("Falha interna inesperada no gateway ({})", ex.getClass().getSimpleName());
        return respostaErro(
                HttpStatus.INTERNAL_SERVER_ERROR,
                "exception",
                "Erro interno inesperado ao processar a requisição clínica.",
                null);
    }

    private ResponseEntity<OperationOutcomeDto> respostaErro(
            HttpStatus status, String codigo, String diagnostico, String expressao) {
        return ResponseEntity.status(status)
                .body(OperationOutcomeDto.of("error", codigo, diagnostico, expressao));
    }
}
