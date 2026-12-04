package br.ufs.fhirsus.exception;

import br.ufs.fhirsus.auditoria.AuditoriaTransmissaoIndisponivelException;
import br.ufs.fhirsus.controller.ClinicalGatewayController;
import br.ufs.fhirsus.dto.fhir.OperationOutcomeDto;
import br.ufs.fhirsus.map.FalhaConversao;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.HttpMediaTypeNotSupportedException;
import org.springframework.web.bind.ServletRequestBindingException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;

/**
 * Tratamento global de exceções para a API Gateway.
 * Converte falhas de validação, sintaxe e regras no formato FHIR
 * OperationOutcome padronizado.
 */
@RestControllerAdvice(assignableTypes = ClinicalGatewayController.class)
public class GlobalExceptionHandler {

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
            case CONFIG_ATIVA_INVALIDA -> "exception";
        };
        HttpStatus status = motivo == ConfiguracaoConversaoIndisponivelException.Motivo.CONFIG_ATIVA_INVALIDA
                ? HttpStatus.INTERNAL_SERVER_ERROR
                : HttpStatus.SERVICE_UNAVAILABLE;
        OperationOutcomeDto outcome = OperationOutcomeDto.of(
                "error", tipo, "[" + motivo + "] " + ex.getMessage(), null);
        return ResponseEntity.status(status).body(outcome);
    }

    @ExceptionHandler(AuditoriaTransmissaoIndisponivelException.class)
    public ResponseEntity<OperationOutcomeDto> handleAuditoriaTransmissaoIndisponivel(
            AuditoriaTransmissaoIndisponivelException falha) {
        if (falha.momento() == AuditoriaTransmissaoIndisponivelException.Momento.DESFECHO) {
            var outcome = OperationOutcomeDto.of("error", "exception",
                    "[AUDITORIA_INDISPONIVEL] Não foi possível gravar o desfecho da transmissão.", null);
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body(outcome);
        }
        var outcome = OperationOutcomeDto.of("error", "transient",
                "[AUDITORIA_INDISPONIVEL] Não foi possível registrar a transmissão antes do envio.", null);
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

    @ExceptionHandler(HttpMediaTypeNotSupportedException.class)
    public ResponseEntity<OperationOutcomeDto> handleMediaTypeNotSupported(HttpMediaTypeNotSupportedException ex) {
        OperationOutcomeDto outcome = OperationOutcomeDto.of(
                "error",
                "not-supported",
                "Content-Type não suportado: " + ex.getContentType(),
                "request.headers"
        );
        return ResponseEntity.status(HttpStatus.UNSUPPORTED_MEDIA_TYPE).body(outcome);
    }

    @ExceptionHandler({ServletRequestBindingException.class, MethodArgumentTypeMismatchException.class})
    public ResponseEntity<OperationOutcomeDto> handleRequestBinding(Exception ex) {
        OperationOutcomeDto outcome = OperationOutcomeDto.of(
                "error",
                "invalid",
                "Parâmetro ou cabeçalho de requisição inválido: " + ex.getMessage(),
                "request"
        );
        return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(outcome);
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<OperationOutcomeDto> handleGenericException(Exception ex) {
        OperationOutcomeDto outcome = OperationOutcomeDto.of(
                "error",
                "exception",
                "Erro interno inesperado ao processar a requisição clínica (" + ex.getClass().getSimpleName() + ")",
                "gateway"
        );
        return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body(outcome);
    }
}
