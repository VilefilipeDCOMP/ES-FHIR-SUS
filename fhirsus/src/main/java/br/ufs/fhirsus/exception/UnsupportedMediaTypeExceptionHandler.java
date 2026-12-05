package br.ufs.fhirsus.exception;

import br.ufs.fhirsus.dto.fhir.OperationOutcomeDto;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.HttpMediaTypeNotSupportedException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

/** Trata Content-Type inválido antes mesmo da seleção do controller. */
@RestControllerAdvice
public class UnsupportedMediaTypeExceptionHandler {

    @ExceptionHandler(HttpMediaTypeNotSupportedException.class)
    public ResponseEntity<OperationOutcomeDto> handle(HttpMediaTypeNotSupportedException ex) {
        return ResponseEntity.status(HttpStatus.UNSUPPORTED_MEDIA_TYPE)
                .contentType(MediaType.parseMediaType("application/fhir+json"))
                .body(OperationOutcomeDto.of(
                        "error", "not-supported", "Content-Type de requisição não suportado", "request.headers"));
    }
}
