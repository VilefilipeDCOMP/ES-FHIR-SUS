package br.ufs.fhirsus.engine;

import br.ufs.fhirsus.config.domain.ConfigInvalidaException;
import br.ufs.fhirsus.config.domain.ConfigSintaxeException;
import br.ufs.fhirsus.config.service.ConfigService;
import br.ufs.fhirsus.config.service.ConfigService.ConfiguracaoAtiva;
import br.ufs.fhirsus.exception.ConfiguracaoConversaoIndisponivelException;
import br.ufs.fhirsus.map.MapeamentoConfig;
import br.ufs.fhirsus.map.MotorConversao;
import br.ufs.fhirsus.map.SentidoConversao;
import br.ufs.fhirsus.validator.ServiceRequestValidator;
import jakarta.persistence.PersistenceException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Primary;
import org.springframework.dao.DataAccessException;
import org.springframework.stereotype.Component;
import org.springframework.transaction.TransactionException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

import java.util.List;
import java.util.Optional;
import java.util.function.Supplier;

/**
 * Adaptador de integração oficial (CT-02 / ADR09) que conecta o pipeline do Gateway
 * ao Motor de Conversão oficial de regras configuráveis (Luiz Manoel) e ao serviço
 * de versionamento de configurações em PostgreSQL (Danilo Campos).
 */
@Primary
@Component
public class MotorConversaoAdapter implements ConversionEngine {

    private static final Logger log = LoggerFactory.getLogger(MotorConversaoAdapter.class);
    private static final String SYSTEM_PEDIDOS_CLINICA = "https://clinica.example/identificadores/pedidos";

    private final MotorConversao motorConversao;
    private final ConfigService configService;

    public MotorConversaoAdapter(ConfigService configService) {
        this.motorConversao = new MotorConversao();
        this.configService = configService;
    }

    @Override
    public ObjectNode converter(JsonNode payload, String recurso, SentidoConversao sentido, MapeamentoConfig configuracao) {
        JsonNode payloadParaMotor = normalizarPayload(payload, recurso, sentido);

        log.info("[MOTOR OFICIAL] Delegando para o MotorConversao oficial para '{}' no sentido {}", recurso, sentido);
        return motorConversao.converter(payloadParaMotor, recurso, sentido, configuracao);
    }

    private JsonNode normalizarPayload(JsonNode payload, String recurso, SentidoConversao sentido) {
        if (!"ServiceRequest".equalsIgnoreCase(recurso)
                || sentido != SentidoConversao.TO_LEGADO
                || payload == null
                || !payload.isObject()) {
            return payload;
        }

        ObjectNode srCopy = null;

        JsonNode identifierNode = payload.get("identifier");
        List<ObjectNode> identifiersValidos = ServiceRequestValidator.coletarItensValidos(identifierNode, "value");
        if (identifiersValidos.isEmpty()) {
            String id = ServiceRequestValidator.textoNaoVazio(payload.get("id"));
            if (id != null) {
                srCopy = (ObjectNode) payload.deepCopy();
                // Alinha o fallback de id ao filtro por system exigido pelo mapeamento MVP.
                srCopy.putArray("identifier").addObject()
                        .put("system", SYSTEM_PEDIDOS_CLINICA)
                        .put("value", id);
            }
        } else if (!itemNoIndiceZeroValido(identifierNode, "value")) {
            srCopy = (ObjectNode) payload.deepCopy();
            substituirPorItensValidos(srCopy, "identifier", identifiersValidos);
        }

        JsonNode codeNode = payload.get("code");
        if (codeNode != null && codeNode.isObject()) {
            JsonNode codingNode = codeNode.get("coding");
            List<ObjectNode> codingsValidos = ServiceRequestValidator.coletarItensValidos(codingNode, "code");
            if (!codingsValidos.isEmpty()) {
                if (!itemNoIndiceZeroValido(codingNode, "code")) {
                    if (srCopy == null) {
                        srCopy = (ObjectNode) payload.deepCopy();
                    }
                    substituirPorItensValidos((ObjectNode) srCopy.get("code"), "coding", codingsValidos);
                }
            } else {
                String textCode = ServiceRequestValidator.textoNaoVazio(codeNode.get("text"));
                if (textCode != null) {
                    if (srCopy == null) {
                        srCopy = (ObjectNode) payload.deepCopy();
                    }
                    ObjectNode codeObj = (ObjectNode) srCopy.get("code");
                    JsonNode codingExistente = codeObj.get("coding");
                    if (codingExistente != null && codingExistente.isArray()
                            && !codingExistente.isEmpty() && codingExistente.get(0).isObject()) {
                        ((ObjectNode) codingExistente.get(0)).put("code", textCode);
                    } else {
                        codeObj.putArray("coding").addObject().put("code", textCode);
                    }
                }
            }
        }

        return srCopy != null ? srCopy : payload;
    }

    private void substituirPorItensValidos(ObjectNode alvo, String campo, List<ObjectNode> itens) {
        ArrayNode array = alvo.putArray(campo);
        for (ObjectNode item : itens) {
            array.add(item.deepCopy());
        }
    }

    private boolean itemNoIndiceZeroValido(JsonNode arrayNode, String campoObrigatorio) {
        if (arrayNode == null || !arrayNode.isArray() || arrayNode.isEmpty()) {
            return false;
        }
        JsonNode primeiro = arrayNode.get(0);
        return primeiro != null && primeiro.isObject()
                && ServiceRequestValidator.textoNaoVazio(primeiro.get(campoObrigatorio)) != null;
    }

    @Override
    public MapeamentoConfig obterConfiguracaoAtiva() {
        return exigirAtiva(configService::ativaComoModelo);
    }

    @Override
    public ConfiguracaoAtiva obterConfiguracaoVersionada() {
        return exigirAtiva(configService::ativaVersionada);
    }

    private static <T> T exigirAtiva(Supplier<Optional<T>> consultar) {
        try {
            return consultar.get()
                    .orElseThrow(ConfiguracaoConversaoIndisponivelException::semConfiguracaoAtiva);
        } catch (DataAccessException | TransactionException | PersistenceException falha) {
            log.warn("[MOTOR ADAPTER] Falha ao consultar configuração ativa ({}).", falha.getClass().getSimpleName());
            throw ConfiguracaoConversaoIndisponivelException.bancoIndisponivel(falha);
        } catch (ConfigSintaxeException | ConfigInvalidaException falha) {
            log.error("[MOTOR ADAPTER] Configuração ativa inválida ou corrompida ({}).", falha.getClass().getSimpleName());
            throw ConfiguracaoConversaoIndisponivelException.configuracaoAtivaInvalida(falha);
        }
    }
}
