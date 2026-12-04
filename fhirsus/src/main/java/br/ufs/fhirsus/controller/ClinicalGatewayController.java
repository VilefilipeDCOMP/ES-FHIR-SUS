package br.ufs.fhirsus.controller;

import br.ufs.fhirsus.auditoria.TentativaTransmissao;
import br.ufs.fhirsus.exception.InvalidPayloadException;
import br.ufs.fhirsus.service.ClinicalOrchestratorService;
import tools.jackson.databind.JsonNode;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestAttribute;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Controller de entrada clínica do Gateway.
 * Atende ao fluxo síncrono ponta a ponta (UC-01, SD01, RF001, RF002, Issue API-04).
 * Recebe a solicitação clínica FHIR R4, orquestra a validação, conversão e chamada ao laboratório,
 * e retorna o Bundle FHIR R4 consolidado com DiagnosticReport e Observation.
 */
@RestController
@RequestMapping("/api/v1/clinical")
public class ClinicalGatewayController {

    private static final long DELAY_MAXIMO_MS = 30_000L;

    private final ClinicalOrchestratorService orchestratorService;
    private final boolean simulacaoHabilitada;

    public ClinicalGatewayController(ClinicalOrchestratorService orchestratorService) {
        this(orchestratorService, true);
    }

    @Autowired
    public ClinicalGatewayController(
            ClinicalOrchestratorService orchestratorService,
            @Value("${lab.mock.simulacao-habilitada:true}") boolean simulacaoHabilitada
    ) {
        this.orchestratorService = orchestratorService;
        this.simulacaoHabilitada = simulacaoHabilitada;
    }

    @PostMapping(
            value = "/requests",
            consumes = {MediaType.APPLICATION_JSON_VALUE, "application/fhir+json"},
            produces = {MediaType.APPLICATION_JSON_VALUE, "application/fhir+json"}
    )
    public ResponseEntity<JsonNode> receberRequisicaoClinica(
            @RequestBody JsonNode payload,
            @RequestAttribute(TentativaTransmissao.ATRIBUTO) TentativaTransmissao tentativa,
            @RequestHeader(value = "X-Simular-Falha-Lab", required = false, defaultValue = "false") boolean simularFalhaLab,
            @RequestHeader(value = "X-Simular-Delay-Lab-Ms", required = false, defaultValue = "0") long delayLabMs
    ) {
        boolean simularFalhaEfetivo = simulacaoHabilitada && simularFalhaLab;
        long delayEfetivoMs = simulacaoHabilitada ? delayLabMs : 0L;

        if (simulacaoHabilitada && (delayEfetivoMs < 0 || delayEfetivoMs > DELAY_MAXIMO_MS)) {
            throw new InvalidPayloadException(
                    "O header X-Simular-Delay-Lab-Ms deve estar entre 0 e " + DELAY_MAXIMO_MS + " ms");
        }

        JsonNode bundleResposta = orchestratorService.processarFluxoCompleto(
                payload, simularFalhaEfetivo, delayEfetivoMs, tentativa);
        return ResponseEntity.ok(bundleResposta);
    }
}
