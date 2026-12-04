package br.ufs.fhirsus.auditoria;

import java.time.Instant;
import java.util.UUID;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.web.PageableDefault;
import org.springframework.data.web.PagedModel;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
class AuditoriaTransmissaoController {

    private final EventoTransmissaoRepository eventos;

    AuditoriaTransmissaoController(EventoTransmissaoRepository eventos) {
        this.eventos = eventos;
    }

    @GetMapping("/api/auditoria/transmissoes")
    PagedModel<Transmissao> consultar(@PageableDefault(size = 50) Pageable pagina) {
        var consulta = PageRequest.of(pagina.getPageNumber(), Math.min(pagina.getPageSize(), 100),
                Sort.by(Sort.Direction.DESC, "ocorridoEm", "id"));
        return new PagedModel<>(eventos.findAll(consulta).map(Transmissao::new));
    }

    record Transmissao(UUID id, Instant ocorridoEm, Integer versaoConfiguracao, Integer statusHttp,
                       TentativaTransmissao.Etapa etapaFalha, EventoTransmissao.CodigoFalha codigoFalha) {
        Transmissao(EventoTransmissao evento) {
            this(evento.getId(), evento.getOcorridoEm(), evento.getVersaoConfiguracao(), evento.getStatusHttp(),
                    evento.getEtapaFalha(), evento.getCodigoFalha());
        }
    }
}
