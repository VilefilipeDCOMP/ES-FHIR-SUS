package br.ufs.fhirsus.config.domain;

import br.ufs.fhirsus.map.MapeamentoConfig;
import br.ufs.fhirsus.map.SentidoConversao;
import tools.jackson.databind.node.ObjectNode;

public record RequisicaoTesteConversao(
        MapeamentoConfig config,
        String recurso,
        SentidoConversao sentido,
        ObjectNode exemploJson) {
}
