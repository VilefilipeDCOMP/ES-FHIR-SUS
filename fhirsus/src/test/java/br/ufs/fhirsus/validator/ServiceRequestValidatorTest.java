package br.ufs.fhirsus.validator;

import br.ufs.fhirsus.exception.FhirStructuralValidationException;
import br.ufs.fhirsus.exception.FhirValidationException;
import br.ufs.fhirsus.validacao.ValidadorFhir;
import ca.uhn.fhir.context.FhirContext;
import ca.uhn.fhir.validation.ResultSeverityEnum;
import ca.uhn.fhir.validation.SingleValidationMessage;
import ca.uhn.fhir.validation.ValidationResult;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class ServiceRequestValidatorTest {

    private static final JsonMapper JSON = JsonMapper.builder().build();
    private static final FhirContext FHIR_CONTEXT = FhirContext.forR4Cached();

    @Test
    void deveReportarFatalAposWarningComoErroEstrutural() {
        ValidadorFhir validadorFhir = mock(ValidadorFhir.class);
        SingleValidationMessage warning = mensagem(
                ResultSeverityEnum.WARNING,
                "ServiceRequest.meta",
                "Aviso de perfil ignorável"
        );
        SingleValidationMessage fatal = mensagem(
                ResultSeverityEnum.FATAL,
                "ServiceRequest.status",
                "Erro estrutural fatal"
        );
        when(validadorFhir.validar(anyString(), eq("ServiceRequest")))
                .thenReturn(new ValidationResult(FHIR_CONTEXT, List.of(warning, fatal)));

        ServiceRequestValidator validator = new ServiceRequestValidator(validadorFhir);
        JsonNode payload = JSON.readTree("""
                {
                  "resourceType": "ServiceRequest",
                  "id": "PED-001",
                  "code": {"coding": [{"code": "2345-7"}]}
                }
                """);

        FhirStructuralValidationException ex = assertThrows(
                FhirStructuralValidationException.class,
                () -> validator.validar(payload)
        );

        assertEquals("Erro estrutural fatal", ex.getMessage());
        assertEquals("ServiceRequest.status", ex.getCampo());
        assertEquals("structure", ex.getCodigoErro());
    }

    @Test
    void deveExtrairPrimeiroNumeroPedidoECodigoExameValidosAposItensIncompletos() {
        ServiceRequestValidator validator = new ServiceRequestValidator();
        JsonNode payload = JSON.readTree("""
                {
                  "resourceType": "ServiceRequest",
                  "id": "PED-FALLBACK",
                  "identifier": [
                    {"system": "https://clinica.example/identificadores/externos"},
                    {"value": "   "},
                    null,
                    "nao-objeto",
                    {"system": "https://clinica.example/identificadores/pedidos", "value": "PED-SEGUNDO"}
                  ],
                  "code": {
                    "coding": [
                      {"system": "http://loinc.org"},
                      {"code": " "},
                      null,
                      "nao-objeto",
                      {"system": "http://loinc.org", "code": "2345-7"},
                      {"code": "2093-3"}
                    ],
                    "text": "TEXTO_SECUNDARIO"
                  }
                }
                """);

        ServiceRequestValidator.ValidClinicalInput input = validator.validar(payload);

        assertEquals("PED-SEGUNDO", input.numeroPedido());
        assertEquals("2345-7", input.codigoExame());
    }

    @Test
    void deveFazerFallbackParaIdECodigoTextQuandoArraysNaoTiveremElementoValido() {
        ServiceRequestValidator validator = new ServiceRequestValidator();
        JsonNode payload = JSON.readTree("""
                {
                  "resourceType": "ServiceRequest",
                  "id": "PED-ID-003",
                  "identifier": [
                    {"system": "https://clinica.example/identificadores/pedidos"},
                    {"value": ""}
                  ],
                  "code": {
                    "coding": [
                      {"system": "http://loinc.org"},
                      {"code": "   "}
                    ],
                    "text": "2345-7"
                  }
                }
                """);

        ServiceRequestValidator.ValidClinicalInput input = validator.validar(payload);

        assertEquals("PED-ID-003", input.numeroPedido());
        assertEquals("2345-7", input.codigoExame());
    }

    @Test
    void deveRejeitarQuandoTodosOsIdentifiersEIdForemInvalidosOuVazios() {
        ServiceRequestValidator validator = new ServiceRequestValidator();
        JsonNode payload = JSON.readTree("""
                {
                  "resourceType": "ServiceRequest",
                  "id": "  ",
                  "identifier": [
                    {"system": "https://clinica.example/identificadores/pedidos"},
                    {"value": ""}
                  ],
                  "code": {"coding": [{"code": "2345-7"}]}
                }
                """);

        FhirValidationException ex = assertThrows(
                FhirValidationException.class,
                () -> validator.validar(payload)
        );

        assertEquals("ServiceRequest.identifier", ex.getCampo());
        assertEquals("required", ex.getCodigoErro());
    }

    private SingleValidationMessage mensagem(ResultSeverityEnum severity, String location, String texto) {
        SingleValidationMessage msg = new SingleValidationMessage();
        msg.setSeverity(severity);
        msg.setLocationString(location);
        msg.setMessage(texto);
        return msg;
    }
}
