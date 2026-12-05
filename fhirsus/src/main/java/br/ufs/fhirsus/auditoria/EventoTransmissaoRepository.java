package br.ufs.fhirsus.auditoria;

import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

interface EventoTransmissaoRepository extends JpaRepository<EventoTransmissao, UUID> {

    @Override
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    <S extends EventoTransmissao> S save(S evento);
}
