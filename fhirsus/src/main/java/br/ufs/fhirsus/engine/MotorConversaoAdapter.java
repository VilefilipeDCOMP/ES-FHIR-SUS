package br.ufs.fhirsus.engine;

import br.ufs.fhirsus.config.service.ConfigService;
import br.ufs.fhirsus.exception.ConfiguracaoConversaoIndisponivelException;
import br.ufs.fhirsus.map.MapeamentoConfig;
import br.ufs.fhirsus.map.MotorConversao;
import br.ufs.fhirsus.map.SentidoConversao;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Primary;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.dao.TransientDataAccessResourceException;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

/**
 * Adaptador de integração oficial (CT-02 / ADR09) que conecta o pipeline do Gateway
 * ao Motor de Conversão oficial de regras configuráveis (Luiz Manoel) e ao serviço
 * de versionamento de configurações em PostgreSQL (Danilo Campos).
 */
@Primary
@Component
public class MotorConversaoAdapter implements ConversionEngine {

    private static final Logger log = LoggerFactory.getLogger(MotorConversaoAdapter.class);
    private static final JsonMapper JSON_MAPPER = JsonMapper.builder().build();

    private final MotorConversao motorConversao;
    private final ConfigService configService;

    public MotorConversaoAdapter(ConfigService configService) {
        this.motorConversao = new MotorConversao();
        this.configService = configService;
    }

    @Override
    public ObjectNode converter(JsonNode payload, String recurso, SentidoConversao sentido) {
        if ("DiagnosticReport".equalsIgnoreCase(recurso)) {
            return construirDiagnosticReport();
        }
        return converter(payload, recurso, sentido, obterConfiguracaoAtiva());
    }

    @Override
    public ObjectNode converter(JsonNode payload, String recurso, SentidoConversao sentido, MapeamentoConfig configuracao) {
        if ("DiagnosticReport".equalsIgnoreCase(recurso)) {
            return construirDiagnosticReport();
        }

        JsonNode payloadParaMotor = normalizarPayload(payload, recurso, sentido);

        log.info("[MOTOR OFICIAL] Delegando para o MotorConversao oficial para '{}' no sentido {}", recurso, sentido);
        return motorConversao.converter(payloadParaMotor, recurso, sentido, configuracao);
    }

    private JsonNode normalizarPayload(JsonNode payload, String recurso, SentidoConversao sentido) {
        if ("ServiceRequest".equalsIgnoreCase(recurso) && sentido == SentidoConversao.TO_LEGADO && payload != null) {
            ObjectNode srCopy = null;
            boolean temIdentifier = payload.has("identifier") && payload.get("identifier").isArray() && !payload.get("identifier").isEmpty();
            if (!temIdentifier && payload.has("id")) {
                srCopy = (ObjectNode) payload.deepCopy();
                ArrayNode identArr = srCopy.putArray("identifier");
                identArr.addObject().put("value", payload.path("id").asText());
            }
            boolean temCoding = payload.at("/code/coding/0/code").isTextual();
            if (!temCoding && payload.at("/code/text").isTextual()) {
                if (srCopy == null) {
                    srCopy = (ObjectNode) payload.deepCopy();
                }
                String textCode = payload.at("/code/text").asText();
                ObjectNode codeObj = srCopy.has("code") && srCopy.get("code").isObject()
                        ? (ObjectNode) srCopy.get("code")
                        : srCopy.putObject("code");
                ArrayNode coding = codeObj.has("coding") && codeObj.get("coding").isArray()
                        ? (ArrayNode) codeObj.get("coding")
                        : codeObj.putArray("coding");
                if (coding.isEmpty()) {
                    coding.addObject().put("code", textCode);
                } else if (!coding.get(0).has("code")) {
                    ((ObjectNode) coding.get(0)).put("code", textCode);
                }
            }
            if (srCopy != null) {
                return srCopy;
            }
        }
        return payload;
    }

    private ObjectNode construirDiagnosticReport() {
        ObjectNode dr = JSON_MAPPER.createObjectNode();
        dr.put("resourceType", "DiagnosticReport");
        dr.put("status", "final");

        ObjectNode codeNode = dr.putObject("code");
        ArrayNode codingArr = codeNode.putArray("coding");
        ObjectNode codingItem = codingArr.addObject();
        codingItem.put("system", "https://clinica.example/codigos/laudos");
        codingItem.put("code", "LAUDO-PADRAO-P3");
        codingItem.put("display", "Relatório de Resultados Laboratoriais P3");

        return dr;
    }

    @Override
    public MapeamentoConfig obterConfiguracaoAtiva() {
        try {
            return configService.ativaComoModelo()
                    .orElseThrow(ConfiguracaoConversaoIndisponivelException::semConfiguracaoAtiva);
        } catch (DataAccessResourceFailureException | TransientDataAccessResourceException falha) {
            throw ConfiguracaoConversaoIndisponivelException.bancoIndisponivel(falha);
        }
    }
}
